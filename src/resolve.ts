import { hexToHsl } from "./color";
import { ELEMENTS, followsBody } from "./elements";
import { familyNames, findFace, nearestCut, reach, type Cut, type Family, quoteless } from "./fonts";
import { tidy, type ElementStyle, type Letters, type Mode, type Settings } from "./settings";

/** How the theme styles an element when the plugin does nothing. */
export interface Baseline {
  family: string;
  weight: number;
  italic: boolean;
  /** Pixels. */
  size: number;
  color: string;
  letters: Letters;
  smallCaps: boolean;
}

export interface Theme {
  base: Record<string, Baseline>;
  /** How much heavier bold is than the text around it. */
  boldStep: number;
  /** The theme's own color set. */
  palette: string[];
  /** The background behind code. */
  codeBackground: string;
}

export interface Resolved {
  family: Family | null;
  familyName: string;
  cut: Cut | null;
  weight: number;
  italic: boolean;
  size: number;
  color: string;
  axes: Record<string, number>;
  version: string;
  letters: Letters;
  smallCaps: boolean;
  /** A chosen font that isn't in this device's list, here or in the body text this follows. */
  missing: string;
  note: string;
}

export type Prop =
  | "font-family" | "font-weight" | "font-style" | "font-size" | "font-stretch" | "font-variation-settings"
  | "font-synthesis" | "strong-family" | "strong-weight" | "text-transform" | "first-letter" | "font-variant-caps" | "color" | "accent-h" | "accent-s" | "accent-l";

export interface Declaration {
  id: string;
  prop: Prop;
  value: string;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const round = (n: number) => Math.round(n * 1000) / 1000;
const touchesFont = (o: ElementStyle | undefined) => !!o && (o.f !== undefined || o.w !== undefined || o.a !== undefined || o.v !== undefined);
const axis = (family: Family | null, tag: string) => family?.axes?.find((a) => a.tag === tag);
const hasItalic = (family: Family) => family.cuts.some((c) => c.italic) && !axis(family, "slnt");

/** The settings that matter to one element: changes to body text are left out if they don't reach it. */
export function scoped(id: string, settings: Settings): Settings {
  const { body, ...others } = settings.elements;
  return !body || followsBody(id, body.fo) ? settings : { ...settings, elements: others };
}

/** What an element's own size is a multiple of. */
export const sizeBasis = (id: string, settings: Settings, theme: Theme): number => scoped(id, settings).elements.body?.s ?? theme.base.body.size;

export function resolve(id: string, all: Settings, theme: Theme, families: Family[], mode: Mode): Resolved {
  const settings = scoped(id, all);
  const own = settings.elements[id] ?? {};
  const base = theme.base[id];
  const bodyBase = theme.base.body;
  const follows = id !== "body" && base.family === bodyBase.family;
  const body = follows ? resolve("body", settings, theme, families, mode) : null;
  const themeFace = findFace(families, base.family);

  // A name saved before its family was joined with the others, such as "Meta Pro Cond", still finds its place.
  const named = own.f === undefined ? null : families.find((f) => f.id === own.f);
  const joined = own.f !== undefined && !named ? findFace(families, `"${own.f}"`) : null;
  const family = own.f !== undefined ? (named ?? joined?.family ?? null) : body ? body.family : (themeFace?.family ?? null);
  const familyName = joined?.family.id ?? own.f ?? body?.familyName ?? family?.id ?? familyNames(base.family)[0] ?? "";

  // A theme can name one cut as a whole family, such as "Askan ExtraLight". CSS then
  // reports 400, so read the real weight from the cut.
  const nominal = (css: number) => (themeFace?.single && css < 600 ? themeFace.cut.weight : css);
  let weight = own.w;
  if (weight === undefined) {
    if (id === "bold" && body && own.f === undefined && touchesFont(settings.elements.body)) weight = strongWeight(body.family, body.weight, theme);
    else if (body && own.f === undefined && base.weight === bodyBase.weight) weight = body.weight;
    else weight = own.f === undefined || own.f === themeFace?.family.id ? nominal(base.weight) : base.weight;
  }
  const wght = axis(family, "wght");
  if (wght) weight = clamp(weight, wght.min, wght.max);

  const sameFont = !!body && (own.f === undefined || familyName === body.familyName);
  const axes = { ...(sameFont ? body.axes : {}), ...own.a };
  // The theme can start from one width of a family, such as "Open Sans Condensed".
  const start = own.f === undefined ? themeFace?.cut : joined?.cut;
  if (family && !family.axes && axes.wdth === undefined && start && start.width !== 100) axes.wdth = start.width;
  const version = own.v ?? (sameFont ? body.version : (start?.version ?? ""));
  const italic = own.i ?? (axes.slnt ? true : base.italic || (body?.italic ?? false));
  const bodyPx = settings.elements.body?.s ?? bodyBase.size;
  const size = id === "body" ? bodyPx : own.s !== undefined ? own.s * bodyPx : (base.size / bodyBase.size) * bodyPx;

  const cut = family && !family.axes ? nearestCut(family, weight, { width: axes.wdth, version, italic }) : null;
  // With no font change in play, the theme's own face is still what shows.
  const shown = touchesFont(own) || (body && touchesFont(settings.elements.body)) ? cut : (themeFace?.cut ?? null);
  const missing = own.f === undefined ? (body?.missing ?? "") : !family && families.length ? own.f : "";
  const notes: string[] = [];
  if (cut && weight >= 600 && cut.weight < 600 && touchesFont(own)) notes.push(`${familyName} has no true bold here. The heaviest is ${cut.name}.`);
  if (shown && italic === false && !shown.upright && touchesFont(own)) notes.push(`${familyName} ${shown.name} is only installed as an italic.`);
  if (family && italic && (touchesFont(own) || own.i !== undefined)) {
    if (axis(family, "slnt")) notes.push(`${familyName} has no true italic, so this uses its slant axis.`);
    else if (shown && !family.axes ? !shown.italic : !hasItalic(family)) notes.push(`${familyName} has no true italic in this weight.`);
  } else if (id === "body" && cut && !cut.italic && touchesFont(own) && !settings.allowSynthetic) {
    notes.push(`${familyName} ${cut.name} has no true italic, so italic text will look upright.`);
  }
  const letters = lettersOf(id, settings, theme);
  const smallCaps = smallCapsOf(id, settings, theme);
  if (smallCaps && family?.smallCaps === false && (own.sc || settings.elements.body?.sc)) notes.push(`${familyName} has no small caps of its own, so these are scaled-down capitals.`);
  if (smallCaps && familyName === "Inter" && !touchesFont(own) && !touchesFont(settings.elements.body)) notes.push("Obsidian's built-in Inter has small caps for only some letters. Another font will look more even.");
  if (letters === "sentence" && own.t) notes.push("Sentence case also lowercases names and acronyms.");
  return { family, familyName, cut, weight, italic, size, color: own.c?.[mode] ?? base.color, axes, version, letters, smallCaps, missing, note: notes.join(" ") };
}

/** Code keeps its own case. Everything else follows body text unless it or the theme says otherwise. */
const followsCase = (id: string) => id !== "body" && id !== "code" && id !== "pre";
function lettersOf(id: string, settings: Settings, { base }: Theme): Letters {
  const { elements } = scoped(id, settings);
  const themed = base[id].letters;
  return elements[id]?.t ?? (themed === "none" && followsCase(id) ? (elements.body?.t ?? themed) : themed);
}
function smallCapsOf(id: string, settings: Settings, { base }: Theme): boolean {
  const { elements } = scoped(id, settings);
  return elements[id]?.sc ?? (base[id].smallCaps || (followsCase(id) && (elements.body?.sc ?? false)));
}

/** Turns one case on, or off if it's on. Small caps combine with the others, which replace each other. */
export function toggleCase(id: string, choice: "small" | Letters, settings: Settings, theme: Theme): Pick<ElementStyle, "t" | "sc"> {
  const { t: _t, sc: _sc, ...rest } = settings.elements[id] ?? {};
  const without: Settings = { ...settings, elements: { ...settings.elements, [id]: rest } };
  if (choice === "small") {
    const sc = !smallCapsOf(id, settings, theme);
    return { sc: sc === smallCapsOf(id, without, theme) ? undefined : sc };
  }
  const t = lettersOf(id, settings, theme) === choice ? "none" : choice;
  return { t: t === lettersOf(id, without, theme) ? undefined : t };
}

const TRANSFORM: Record<Letters, string> = { none: "none", upper: "uppercase", title: "capitalize", sentence: "lowercase" };

function strongWeight(family: Family | null, weight: number, theme: Theme): number {
  const heavier = weight + theme.boldStep;
  const wght = axis(family, "wght");
  if (wght) return Math.min(heavier, wght.max);
  // Static fonts jump between cuts, so aim for a real bold even from a light text weight.
  return Math.min(Math.max(heavier, 600), 1000);
}

/** Everything the plugin has to say to CSS. Untouched settings produce nothing. */
export function declare(all: Settings, theme: Theme, families: Family[], mode: Mode): Declaration[] {
  const out: Declaration[] = [];
  const { body } = all.elements;
  for (const def of ELEMENTS) {
    const settings = scoped(def.id, all);
    const bodyStyle = settings.elements.body;
    const own = settings.elements[def.id] ?? {};
    const add = (prop: Prop, value: string) => out.push({ id: def.id, prop, value });
    const color = own.c?.[mode];
    if (color && def.id === "accent") {
      const [h, s, l] = hexToHsl(color).map((n) => String(round(n)));
      add("accent-h", h);
      add("accent-s", `${s}%`);
      add("accent-l", `${l}%`);
    } else if (color) add("color", color);
    if (def.kind === "color") continue;

    if (own.s !== undefined) add("font-size", def.id === "body" ? `${own.s}px` : !bodyStyle && body?.s !== undefined ? `${round(own.s * theme.base.body.size)}px` : def.kind === "inline" ? `${own.s}em` : `calc(var(--font-preferred-size, var(--font-text-size)) * ${own.s})`);

    const r = resolve(def.id, settings, theme, families, mode);
    const base = theme.base[def.id];
    const follows = def.id !== "body" && base.family === theme.base.body.family;
    const names = familyNames(base.family).map((n) => (/^[a-z-]+$/i.test(n) ? n : `"${n}"`));
    const stack = (...first: string[]) => {
      const own = [...new Set(first)];
      return [...own.map((n) => `"${quoteless(n)}"`), ...names.filter((n) => !own.includes(n.replace(/"/g, "")))].join(", ");
    };

    if (own.t !== undefined) {
      add("text-transform", TRANSFORM[own.t]);
      add("first-letter", own.t === "sentence" ? "uppercase" : TRANSFORM[own.t]);
    }
    // All caps with small caps means every letter is a small capital.
    if (own.sc !== undefined || (own.t !== undefined && r.smallCaps)) add("font-variant-caps", !r.smallCaps ? "normal" : r.letters === "upper" ? "all-small-caps" : "small-caps");

    // Headings and other heavy elements need their own cut when body text moves to a static font.
    const derived = !touchesFont(own) && follows && def.id !== "bold" && touchesFont(bodyStyle) && !!r.cut && base.weight !== theme.base.body.weight;
    const touched = touchesFont(own) || derived;
    const setsFace = own.f !== undefined || own.w !== undefined || derived || (!!r.cut && touched);
    let managed = false;

    if (setsFace && r.family && r.cut) {
      const { css, weight } = reach(r.family, r.cut);
      add("font-family", stack(css, r.cut.css));
      add("font-weight", String(weight));
      managed = true;
    } else if (setsFace) {
      if (own.f !== undefined) add("font-family", stack(r.family?.cuts[0].css ?? own.f));
      if (own.w !== undefined || (own.f !== undefined && r.family)) add("font-weight", String(round(r.weight)));
      managed = !!r.family;
    }

    /** Notes pass body text's style down to everything in them, so an element that doesn't match it restates the theme's. */
    const hold = (from: ElementStyle, managed: boolean) => {
      const keep = (prop: Prop, value: string) => { if (!has(prop)) add(prop, value); };
      if (touchesFont(from)) {
        if (!managed) {
          keep("font-family", names.join(", "));
          keep("font-weight", String(base.weight));
          keep("font-synthesis", "weight style small-caps");
          keep("strong-family", names.join(", "));
          keep("strong-weight", String(Math.min(1000, base.weight + theme.boldStep)));
        }
        keep("font-stretch", "100%");
        keep("font-variation-settings", "normal");
      }
      if (from.i !== undefined || from.a?.slnt !== undefined) keep("font-style", base.italic ? "italic" : "normal");
      if (from.s !== undefined) keep("font-size", `${round(base.size)}px`);
      if (from.t !== undefined || from.sc !== undefined) {
        keep("text-transform", TRANSFORM[r.letters]);
        keep("first-letter", TRANSFORM[r.letters]);
        keep("font-variant-caps", r.smallCaps ? "small-caps" : "normal");
      }
      // Only text without a color of its own takes on body text's.
      if (from.c?.[mode] && base.color === theme.base.body.color) keep("color", base.color);
    };
    const slant = r.axes.slnt ?? axis(r.family, "slnt")?.min;
    const slanted = r.italic && slant !== undefined && !!axis(r.family, "slnt");
    if (own.i !== undefined || own.a?.slnt !== undefined || (own.f !== undefined && slanted)) add("font-style", !r.italic ? "normal" : slanted ? `oblique ${round(-slant)}deg` : "italic");

    if (touched && r.family?.axes) {
      if (own.a?.wdth !== undefined) add("font-stretch", `${own.a.wdth}%`);
      const direct = Object.entries(r.axes).filter(([tag]) => !["wght", "wdth", "slnt"].includes(tag) && axis(r.family, tag));
      if (direct.length) add("font-variation-settings", direct.map(([tag, v]) => `"${tag}" ${v}`).join(", "));
    }
    const has = (prop: Prop) => out.some((d) => d.id === def.id && d.prop === prop);
    if (own.f !== undefined && follows && bodyStyle?.a && own.f !== bodyStyle.f) {
      if (!has("font-stretch")) add("font-stretch", "100%");
      if (!has("font-variation-settings")) add("font-variation-settings", "normal");
    }

    if (managed && !settings.allowSynthetic) add("font-synthesis", "small-caps");
    if (managed && def.kind === "block" && r.family) {
      const strong = strongWeight(r.family, r.weight, theme);
      const cut = r.cut ? nearestCut(r.family, strong, { width: r.cut.width, version: r.cut.version }) : null;
      const bold = cut ? reach(r.family, cut) : null;
      add("strong-family", bold && cut ? stack(bold.css, cut.css) : stack(r.family.cuts[0].css));
      add("strong-weight", String(round(bold?.weight ?? strong)));
    }
    if (body && !bodyStyle) hold(body, managed);
  }
  return out;
}

/** Stops elements from matching body text and gives each the look it has now. `keep` lists the groups that still match. */
export function detach(ids: string[], settings: Settings, theme: Theme, families: Family[], mode: Mode, keep: string): Settings["elements"] {
  const { body } = settings.elements;
  const elements = { ...settings.elements };
  if (!body) return elements;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
  // Elements with a font of their own, such as code, still inherited these two.
  const passed = (prop: Prop) => declare({ ...settings, elements: { body } }, theme, families, mode).find((d) => d.id === "body" && d.prop === prop)?.value;
  const [weight, style] = [Number(passed("font-weight")), passed("font-style")];
  for (const id of ids) {
    const base = theme.base[id];
    const now = resolve(id, settings, theme, families, mode);
    const next: ElementStyle = { ...elements[id] };
    const alone = () => resolve(id, { ...settings, elements: { [id]: next } }, theme, families, mode);
    if (next.s !== undefined || !near(now.size, base.size)) next.s = now.size / theme.base.body.size;
    if (alone().familyName !== now.familyName) next.f = now.familyName;
    if (alone().weight !== now.weight) next.w = now.weight;
    // Bold elements got a real cut of their own when body text changed font. Restating the weight keeps it.
    if (touchesFont(body) && now.cut && !touchesFont(next) && base.family === theme.base.body.family && base.weight !== theme.base.body.weight) next.w = now.weight;
    const { axes } = alone();
    for (const [tag, value] of Object.entries(now.axes)) if (axes[tag] !== value) next.a = { ...next.a, [tag]: value };
    if (alone().version !== now.version) next.v = now.version;
    if (alone().italic !== now.italic) next.i = now.italic;
    if (base.family !== theme.base.body.family) {
      // A family with a single weight looks the same at any weight that isn't bold.
      const single = findFace(families, base.family)?.single && weight < 600;
      if (weight && !touchesFont(next) && base.weight === theme.base.body.weight && weight !== base.weight && !single) next.w = weight;
      if (style && next.i === undefined && !base.italic && style !== "normal") next.i = true;
    }
    if (alone().letters !== now.letters) next.t = now.letters;
    if (alone().smallCaps !== now.smallCaps) next.sc = now.smallCaps;
    // The theme's colors are known only for the mode in use.
    if (body.c?.[mode] && !next.c?.[mode] && base.color === theme.base.body.color) next.c = { ...next.c, [mode]: body.c[mode] };
    const kept = tidy(next);
    if (kept) elements[id] = kept;
    else delete elements[id];
  }
  elements.body = { ...body, fo: keep };
  return elements;
}
