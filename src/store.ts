import { contrast, harmonyColors, HARMONIES, hexToHsl, hslToHex, parseHex, readable, type Harmony } from "./color";
import { isElement } from "./elements";
import type { Axis } from "./fvar";
import { FOLLOWERS, FOLLOW_DEFAULT, FOLLOW_OLD, followsBody } from "./elements";
import type { Family } from "./fonts";
import { MAIN, NAME_LENGTH, newId, sameContent, type Profiles } from "./profiles";
import { detach, resolve, type Theme } from "./resolve";
import { MAX_COLORS, readPalettes, tidy, type ElementStyle, type Mode, type Palette, type Settings } from "./settings";

type Core = Pick<Settings, "elements" | "wheel" | "palettes" | "colors">;
interface Step extends Core {
  held: Core | null;
}

/** Which swatch each element takes when a palette is suggested for the whole note. */
const SUGGESTED: [string, number][] = [
  ["h1", 0], ["h2", 1], ["h3", 2], ["h4", 3], ["h5", 4], ["h6", 5], ["bold", 0], ["italic", 1],
  ["link", 1], ["ext", 2], ["unres", 3], ["tag", 1], ["ctitle", 2], ["done", 3],
];

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** Edits closer together than this, on the same control, undo as one step. */
const JOIN_MS = 700;

/**
 * Holds the settings and every way to change them. A color belongs to one element.
 * Only an unconfirmed suggestion ties elements to the wheel, as `w<swatch>`.
 */
export class Store {
  mode: Mode = "dark";
  wheelOpen = false;
  onChange: () => void = () => {};
  /** Someone chose another profile on this device. */
  onProfile: (id: string) => void = () => {};
  /** The profile this device uses. */
  profile = MAIN;
  private history: Step[] = [];
  private held: Core | null = null;
  private last = { key: "", at: 0 };

  constructor(public data: Settings, public theme: Theme, profile = MAIN) {
    if (profile !== MAIN) this.enter(profile);
  }

  get selected(): string { return this.data.ui.selected; }
  get previewing(): boolean { return this.held !== null; }
  get canUndo(): boolean { return this.history.length > 0; }

  // ---- Reading -------------------------------------------------------------

  color(id: string, mode = this.mode): string {
    const v = this.data.elements[id]?.c?.[mode];
    if (!v) return this.theme.base[id].color;
    if (!v.startsWith("w")) return v;
    const set = this.swatches();
    return readable(set[Number(v.slice(1))] ?? set[0], this.color("bg", mode));
  }

  swatches(): string[] {
    const w = this.data.wheel;
    return w.list ?? harmonyColors(w);
  }

  /** Contrast between an element and what sits behind it. For the page, against body text. */
  contrast(id: string): number {
    if (id === "bg") return contrast(this.color("body"), this.color("bg"));
    return contrast(this.color(id), id === "code" || id === "pre" ? this.theme.codeBackground : this.color("bg"));
  }

  /** Settings with any preview colors worked out, for styling. */
  effective(): Settings {
    if (!this.held) return this.data;
    const data = copy(this.data);
    this.freeze(data);
    return data;
  }

  /** What to save: a preview that was never confirmed is left out. */
  snapshot(): Settings {
    const data = { ...this.data, ...this.beforePreview() };
    const current = { ...data.profiles[this.profile], elements: data.elements };
    return copy({ ...data, profiles: { ...data.profiles, [this.profile]: current } });
  }

  /** The colors and wheel from before the preview, with type edits made since. */
  private beforePreview(): Partial<Core> {
    if (!this.held) return {};
    const elements: Settings["elements"] = {};
    for (const id of new Set([...Object.keys(this.data.elements), ...Object.keys(this.held.elements)])) {
      const style = tidy({ ...this.data.elements[id], c: this.held.elements[id]?.c });
      if (style) elements[id] = style;
    }
    return { elements, wheel: this.held.wheel };
  }

  // ---- Undo ----------------------------------------------------------------

  private core(): Core {
    const { elements, wheel, palettes, colors } = this.data;
    return copy({ elements, wheel, palettes, colors });
  }

  private edit(key: string, change: () => void): void {
    const now = Date.now();
    if (!key || key !== this.last.key || now - this.last.at > JOIN_MS) this.history.push({ ...this.core(), held: copy(this.held) });
    if (this.history.length > 80) this.history.shift();
    this.last = { key, at: now };
    change();
    this.onChange();
  }

  undo(): void {
    const step = this.history.pop();
    if (!step) return;
    const { held, ...core } = step;
    Object.assign(this.data, core);
    this.held = held;
    this.last = { key: "", at: 0 };
    this.onChange();
  }

  // ---- Elements ------------------------------------------------------------

  select(id: string): void {
    if (!isElement(id)) return;
    this.data.ui.selected = id;
    this.last = { key: "", at: 0 };
    this.seed();
    this.onChange();
  }

  private write(change: Partial<ElementStyle>, id = this.selected): void {
    const next = tidy({ ...this.data.elements[id], ...change });
    if (next) this.data.elements[id] = next;
    else delete this.data.elements[id];
  }

  /** Merges values into the selected element. `undefined` clears one back to the theme. */
  patch(key: string, change: Partial<ElementStyle>): void {
    this.edit(`${this.selected}:${key}`, () => this.write(change));
  }

  setAxis(tag: string, value: number | undefined): void {
    const a = { ...this.data.elements[this.selected]?.a };
    if (value === undefined) delete a[tag];
    else a[tag] = value;
    this.patch(`axis-${tag}`, tag === "slnt" ? { a, i: value === undefined ? undefined : value !== 0 } : { a });
  }

  setFont(family: string | undefined, axes: Axis[] = []): void {
    this.edit("", () => {
      const kept = Object.entries(this.data.elements[this.selected]?.a ?? {}).flatMap(([tag, v]) => {
        const axis = axes.find((x) => x.tag === tag);
        return axis ? [[tag, Math.max(axis.min, Math.min(axis.max, v))] as const] : [];
      });
      this.write({ f: family, a: Object.fromEntries(kept), v: undefined });
    });
  }

  resetElement(): void {
    this.edit("", () => {
      // What matches body text is a choice about other elements, so it stays.
      const fo = this.selected === "body" ? this.data.elements.body?.fo : undefined;
      delete this.data.elements[this.selected];
      if (fo !== undefined) this.write({ fo });
      this.seed();
    });
  }

  /** Lets body text change a group of elements, or stops it while each keeps its look. */
  setFollows(group: string, on: boolean, families: Family[]): void {
    const ids = FOLLOWERS.find((g) => g.id === group)?.ids;
    const chosen = this.data.elements.body?.fo ?? FOLLOW_DEFAULT;
    if (!ids || followsBody(ids[0], chosen) === on) return;
    const fo = FOLLOWERS.filter((g) => (g.id === group ? on : followsBody(g.ids[0], chosen))).map((g) => g.id).join(",");
    this.edit("", () => {
      const { elements } = this.data;
      if (!on) {
        // Not matching starts to count only once it's written down.
        elements.body = { ...elements.body, fo: chosen };
        this.data.elements = detach(ids, this.data, this.theme, families, this.mode, fo);
        return;
      }
      const sizes = ids.map((id) => [id, resolve(id, this.data, this.theme, families, this.mode).size] as const);
      const basis = elements.body?.s ?? this.theme.base.body.size;
      for (const [id, size] of sizes) if (elements[id]?.s !== undefined) elements[id] = { ...elements[id], s: size / basis };
      elements.body = { ...elements.body, fo };
    });
  }

  /** Elements in an older profile stop matching body text, and each keeps its look. Done on a device that uses the profile, where its theme can be measured. */
  settle(families: Family[]): boolean {
    if (this.data.elements.body?.fo !== FOLLOW_OLD) return false;
    const ids = FOLLOWERS.filter((g) => !followsBody(g.ids[0])).flatMap((g) => g.ids);
    this.data.elements = detach(ids, this.data, this.theme, families, this.mode, FOLLOW_DEFAULT);
    return true;
  }

  resetAll(): void {
    this.edit("", () => {
      this.data.elements = {};
      this.held = null;
      this.seed();
    });
  }

  // ---- Color ---------------------------------------------------------------

  openWheel(open: boolean): void {
    this.wheelOpen = open;
    this.seed();
    this.onChange();
  }

  /** Colors previewed in one mode are settled before the other takes over, while its background is still known. */
  setTheme(theme: Theme, mode: Mode): void {
    if (this.held && mode !== this.mode) this.freeze(this.data);
    this.theme = theme;
    this.mode = mode;
    this.seed();
  }

  /** Takes settings saved by another device. Undo steps and previews belong to the old ones. */
  replace(data: Settings, profile = MAIN): void {
    this.data = data;
    this.enter(profile);
  }

  // ---- Profiles ------------------------------------------------------------

  get profileName(): string { return this.data.profiles[this.profile].name; }

  /** Undo steps and previews belong to the profile they were made in. */
  private enter(id: string): void {
    this.profile = Object.hasOwn(this.data.profiles, id) ? id : MAIN;
    this.data.elements = this.data.profiles[this.profile].elements;
    this.held = null;
    this.history = [];
    this.last = { key: "", at: 0 };
    this.seed();
  }

  private switchTo(id: string, change: (profiles: Profiles) => void = () => {}): void {
    this.data = this.snapshot();
    change(this.data.profiles);
    this.enter(id);
    this.onProfile(this.profile);
    this.onChange();
  }

  useProfile(id: string): void { if (id !== this.profile) this.switchTo(id); }

  /** Makes a profile from a copy of another, or from the theme alone, and uses it on this device. */
  addProfile(name: string, from?: string): void {
    const id = newId();
    this.switchTo(id, (all) => { all[id] = { name: name.trim().slice(0, NAME_LENGTH), elements: from && all[from] ? copy(all[from].elements) : {} }; });
  }

  renameProfile(name: string): void {
    this.data.profiles[this.profile].name = name.trim().slice(0, NAME_LENGTH);
    this.onChange();
  }

  deleteProfile(): void {
    const id = this.profile;
    if (id !== MAIN) this.switchTo(MAIN, (all) => { delete all[id]; });
  }

  /** Takes in other devices' profiles. Undo survives unless the profile in use has changed. */
  adopt(profiles: Profiles): void {
    const { profiles: mine } = this.snapshot();
    const same = Object.hasOwn(profiles, this.profile) && sameContent(profiles[this.profile].elements, mine[this.profile].elements);
    this.data.profiles = copy(profiles);
    if (!same) this.enter(this.profile);
  }

  /** Points the wheel at the selected element without changing any color. */
  private seed(): void {
    const w = this.data.wheel;
    if (!this.wheelOpen || this.held) return;
    if (w.harmony === "none" && !w.list) {
      const [h, s, l] = hexToHsl(this.color(this.selected));
      Object.assign(w, { h, s, l, active: 0 });
    } else this.match();
  }

  private match(): void {
    const i = this.swatches().indexOf(this.color(this.selected));
    this.data.wheel.active = i < 0 ? null : i;
  }

  private setColor(value: string | undefined): void {
    this.write({ c: tidy({ ...this.data.elements[this.selected]?.c, [this.mode]: value } as ElementStyle) as ElementStyle["c"] });
  }

  private follow(swatch: number): void {
    if (this.held) return;
    const w = this.data.wheel;
    w.active ??= swatch;
    this.setColor(this.swatches()[w.active] ?? this.swatches()[0]);
  }

  harmony(next: Harmony | "saved"): void {
    this.edit("", () => {
      const w = this.data.wheel;
      if (next === "saved") {
        if (w.saved) w.list = [...w.saved];
      } else {
        const single = next === "none" || (w.harmony === "none" && !w.list);
        const [h, s, l] = hexToHsl(!this.held && single ? this.color(this.selected) : this.swatches()[0]);
        this.data.wheel = { h, s, l, harmony: next, active: null, ...(w.saved ? { saved: w.saved } : {}) };
      }
      if (!this.held) this.match();
    });
  }

  /** Moves one handle on the wheel to a hue and saturation. */
  turn(handle: number, hue: number, saturation: number): void {
    this.edit(`${this.selected}:wheel`, () => {
      const w = this.data.wheel;
      if (w.list) {
        const l = hexToHsl(w.list[handle])[2];
        w.list = w.list.map((c, i) => (i === handle ? hslToHex(hue, saturation, l) : c));
        if (!this.held) w.active = handle;
      } else {
        w.h = (hue - (HARMONIES[w.harmony].hues[handle] ?? 0) + 360) % 360;
        w.s = saturation;
      }
      this.follow(handle);
    });
  }

  lightness(l: number): void {
    this.edit(`${this.selected}:lightness`, () => {
      const w = this.data.wheel;
      if (w.list) w.list = w.list.map((c) => { const [h, s] = hexToHsl(c); return hslToHex(h, s, l); });
      w.l = l;
      this.follow(0);
    });
  }

  hex(value: string): boolean {
    const hex = parseHex(value);
    if (!hex) return false;
    this.edit(`${this.selected}:hex`, () => {
      const w = this.data.wheel;
      const at = (w.active ??= 0);
      const [h, s, l] = hexToHsl(hex);
      if (w.list) w.list = w.list.map((c, i) => (i === at ? hex : c));
      else {
        if (w.harmony === "mono") w.active = 0;
        Object.assign(w, { h: (h - (HARMONIES[w.harmony].hues[at] ?? 0) + 360) % 360, s, l });
      }
      if (!this.held) this.setColor(hex);
    });
    return true;
  }

  useSwatch(i: number): void {
    this.edit("", () => {
      if (this.held) this.setColor(`w${i}`);
      else {
        this.data.wheel.active = i;
        this.setColor(this.swatches()[i]);
      }
    });
  }

  /** Uses a tint, tone, or shade. */
  useColor(hex: string): void {
    this.edit("", () => {
      this.setColor(hex);
      this.seed();
    });
  }

  clearColor(): void {
    this.edit("", () => {
      this.setColor(undefined);
      this.seed();
    });
  }

  // ---- Suggested assignments -------------------------------------------------

  suggest(): void {
    this.edit("", () => {
      this.held ??= this.core();
      const n = this.swatches().length;
      for (const [id, i] of SUGGESTED) this.write({ c: { ...this.data.elements[id]?.c, [this.mode]: `w${i % n}` } }, id);
    });
  }

  private freeze(data: Settings): void {
    for (const mode of ["dark", "light"] as const)
      for (const [id, style] of Object.entries(data.elements)) if (style.c?.[mode]?.startsWith("w")) style.c[mode] = this.color(id, mode);
  }

  keep(): void {
    if (!this.held) return;
    this.edit("", () => {
      const data = copy(this.data);
      this.freeze(data);
      this.data.elements = data.elements;
      this.held = null;
      this.seed();
    });
  }

  drop(): void {
    if (!this.held) return;
    Object.assign(this.data, copy(this.beforePreview()));
    this.held = null;
    this.seed();
    this.onChange();
  }

  // ---- Saved swatches --------------------------------------------------------

  /** Saves the selected element's color. Returns false if it's already saved or there's no room. */
  saveColor(): boolean {
    const hex = this.color(this.selected);
    const { colors } = this.data;
    if (colors.includes(hex) || colors.length >= MAX_COLORS) return false;
    this.edit("", () => { this.data.colors = [...colors, hex]; });
    return true;
  }

  removeColor(i: number): void {
    this.edit("", () => { this.data.colors = this.data.colors.filter((_, j) => j !== i); });
  }

  // ---- Palettes ------------------------------------------------------------

  loadPalette(colors: string[]): void {
    this.edit("", () => {
      const w = this.data.wheel;
      const [h, s, l] = hexToHsl(colors[0]);
      this.data.wheel = { h, s, l, harmony: w.harmony, list: [...colors], saved: [...colors], active: null };
      if (!this.held) this.match();
    });
  }

  private palettes(change: (list: Palette[]) => Palette[]): void {
    this.edit("", () => { this.data.palettes = change([...this.data.palettes]); });
  }

  savePalette(name: string, colors = this.swatches()): void {
    this.palettes((list) => [...list, { name: name.trim() || `Palette ${list.length + 1}`, colors: [...colors] }]);
  }
  renamePalette(i: number, name: string): void {
    if (name.trim()) this.palettes((list) => list.map((p, j) => (j === i ? { ...p, name: name.trim() } : p)));
  }
  duplicatePalette(i: number): void {
    this.palettes((list) => [...list.slice(0, i + 1), { name: `${list[i].name} copy`, colors: [...list[i].colors] }, ...list.slice(i + 1)]);
  }
  deletePalette(i: number): void { this.palettes((list) => list.filter((_, j) => j !== i)); }

  exportPalettes(): string { return JSON.stringify(this.data.palettes, null, 2); }

  /** Adds palettes from JSON and returns how many were usable. */
  importPalettes(json: string): number {
    let found: Palette[];
    try {
      found = readPalettes(JSON.parse(json));
    } catch {
      return 0;
    }
    if (found.length) this.palettes((list) => [...list, ...found]);
    return found.length;
  }
}
