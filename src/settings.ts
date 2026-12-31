import { readCatalog, type Catalog } from "./catalog";
import { HARMONIES, parseHex, type Harmony } from "./color";
import { FOLLOW_OLD, FOLLOWERS, isElement } from "./elements";
import { completeCut, type Family } from "./fonts";
import { MAIN, profilesFrom, readProfiles, sameContent, writeProfiles, type Profile, type Profiles } from "./profiles";

export type Mode = "dark" | "light";

export const LETTERS = ["none", "upper", "title", "sentence"] as const;
export type Letters = (typeof LETTERS)[number];

/** What someone changed on one element. A missing value means "same as the theme". */
export interface ElementStyle {
  /** Font family. */
  f?: string;
  /** Weight. */
  w?: number;
  /** Italic. */
  i?: boolean;
  /** Size: pixels for body text. Otherwise a multiple of the body size, or of the theme's body size if the element doesn't match body text. */
  s?: number;
  /** Variable font axes other than weight. A static font uses `wdth` to choose among its widths. */
  a?: Record<string, number>;
  /** Version of the design, such as "Caption". */
  v?: string;
  /** Letter case. "none" shows text as typed where the theme or body text would change it. */
  t?: Letters;
  /** Small caps, which can go with any letter case. */
  sc?: boolean;
  /** Body text only: the groups of elements that match it, separated by commas. */
  fo?: string;
  /** Color, kept separately for each mode. */
  c?: Partial<Record<Mode, string>>;
}

/** How many single swatches can be saved. */
export const MAX_COLORS = 10;

export interface Palette {
  name: string;
  colors: string[];
}

export interface Wheel {
  h: number;
  s: number;
  l: number;
  harmony: Harmony;
  /** A loaded palette, while it is in use. */
  list?: string[];
  /** The last loaded palette, so it can be chosen again. */
  saved?: string[];
  /** The swatch the selected element uses. */
  active: number | null;
}

export interface Settings {
  /** Files with version 1 are from when everything matched body text. */
  version: 2;
  paused: boolean;
  allowSynthetic: boolean;
  /** Show the icon in the left sidebar. */
  ribbon: boolean;
  /** The edits of the profile this device uses. */
  elements: Record<string, ElementStyle>;
  /** Every profile. The one in use can lag behind `elements`; a snapshot from the store has them all up to date. */
  profiles: Profiles;
  palettes: Palette[];
  /** Single swatches someone saved, shared by every profile. */
  colors: string[];
  wheel: Wheel;
  /** Font details for families in use, so styles apply before the font list loads. */
  fonts: Family[];
  /** The font list from a computer, for phones and tablets, which can't list their own. */
  catalog?: Catalog;
  ui: { selected: string; single: boolean; split: number };
}

export const defaults = (): Settings => ({
  version: 2,
  paused: false,
  allowSynthetic: false,
  ribbon: true,
  elements: {},
  profiles: { [MAIN]: { name: "Main", elements: {} } },
  palettes: [],
  colors: [],
  wheel: { h: 210, s: 80, l: 65, harmony: "none", active: null },
  fonts: [],
  ui: { selected: "h1", single: false, split: 44 },
});

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : undefined);
const hexes = (v: unknown) => (Array.isArray(v) ? v.map((c) => (typeof c === "string" ? parseHex(c) : null)).filter((c): c is string => !!c) : []);
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** Removes empty values, so an untouched element leaves nothing behind. */
export function tidy(style: ElementStyle): ElementStyle | undefined {
  const kept = (Object.entries(style) as [string, unknown][]).filter(([, v]) => v !== undefined && !(v !== null && typeof v === "object" && !Object.keys(v).length));
  return kept.length ? Object.fromEntries(kept) : undefined;
}

function repairStyle(id: string, raw: unknown): ElementStyle | undefined {
  const r = obj(raw);
  const c = obj(r.c);
  const color = (v: unknown) => (typeof v === "string" ? (parseHex(v) ?? undefined) : undefined);
  const axes = Object.entries(obj(r.a)).filter(([tag, v]) => /^[ -!#-[\]-~]{4}$/.test(tag) && num(v, -1e5, 1e5) !== undefined);
  return tidy({
    f: text(r.f)?.replace(/["\\\n]/g, ""),
    w: num(r.w, 1, 1000),
    i: typeof r.i === "boolean" ? r.i : undefined,
    s: id === "body" ? num(r.s, 6, 200) : num(r.s, 0.1, 20),
    a: Object.fromEntries(axes) as Record<string, number>,
    v: typeof r.v === "string" ? r.v.slice(0, 80) : undefined,
    t: LETTERS.find((t) => t === r.t),
    fo: id === "body" && typeof r.fo === "string" ? r.fo === FOLLOW_OLD ? r.fo : FOLLOWERS.filter((g) => (r.fo as string).split(",").includes(g.id)).map((g) => g.id).join(",") : undefined,
    sc: typeof r.sc === "boolean" ? r.sc : undefined,
    c: tidy({ dark: color(c.dark), light: color(c.light) } as ElementStyle) as ElementStyle["c"],
  });
}

export function readPalettes(raw: unknown): Palette[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((p) => ({ name: text(obj(p).name)?.slice(0, 60) ?? "Palette", colors: hexes(obj(p).colors) })).filter((p) => p.colors.length);
}

function repairElements(raw: unknown): Settings["elements"] {
  const elements: Settings["elements"] = {};
  for (const [id, style] of Object.entries(obj(raw))) {
    const fixed = isElement(id) ? repairStyle(id, style) : undefined;
    if (fixed) elements[id] = fixed;
  }
  return elements;
}

/** Settings from before the choice existed say that everything matches body text, because it did. */
function readFile(raw: Obj): Profiles {
  const profiles = readProfiles(raw, repairElements);
  if (isLinked(raw)) for (const { elements } of Object.values(profiles)) if (elements.body) elements.body.fo = FOLLOW_OLD;
  return profiles;
}

/** The profiles in a data file, given the ones this device already knows. */
export const fileProfiles = (raw: unknown, known: Profiles): Profiles => {
  const found = profilesFrom(raw, known, readFile);
  if (!isLinked(raw)) return found;
  // An older version drops what it doesn't know, so a profile it left alone comes back from memory.
  const bare = ({ name, elements: { body, ...others } }: Profile) => ({ name, elements: { ...others, body: tidy({ ...body, fo: undefined }) } });
  return Object.fromEntries(Object.entries(found).map(([id, p]) => [id, known[id] && sameContent(bare(known[id]), bare(p)) ? known[id] : p]));
};

/** What goes in the data file. */
export function toFile({ profiles, elements: _, ...rest }: Settings): Record<string, unknown> {
  return { ...rest, ...writeProfiles(profiles) };
}

/** Whether a data file comes from a version in which everything matched body text. */
export const isLinked = (raw: unknown): boolean => Object.keys(obj(raw)).length > 0 && obj(raw).version !== 2;

/** Accepts anything a past or damaged data file might hold and returns settings that are safe to use. */
export function repair(raw: unknown): Settings {
  const r = obj(raw);
  const d = defaults();
  const profiles = readFile(r);
  const w = obj(r.wheel);
  const [h, s, l] = [num(w.h, 0, 360), num(w.s, 0, 100), num(w.l, 0, 100)];
  const known = typeof w.harmony === "string" && Object.hasOwn(HARMONIES, w.harmony);
  const wheel: Wheel = h === undefined || s === undefined || l === undefined || !known ? d.wheel : { h, s, l, harmony: w.harmony as Harmony, active: num(w.active, 0, 20) ?? null };
  for (const key of ["list", "saved"] as const) if (known && hexes(w[key]).length) wheel[key] = hexes(w[key]);
  const ui = obj(r.ui);
  const catalog = readCatalog(r.catalog);
  return {
    version: 2,
    paused: r.paused === true,
    allowSynthetic: r.allowSynthetic === true,
    ribbon: r.ribbon !== false,
    elements: profiles[MAIN].elements,
    profiles,
    palettes: readPalettes(r.palettes),
    colors: [...new Set(hexes(r.colors))].slice(0, MAX_COLORS),
    wheel,
    fonts: Array.isArray(r.fonts) ? r.fonts.filter(isFamily).map((f) => ({ ...f, cuts: f.cuts.map(completeCut) })) : [],
    ...(catalog ? { catalog } : {}),
    ui: {
      selected: typeof ui.selected === "string" && isElement(ui.selected) ? ui.selected : d.ui.selected,
      single: ui.single === true,
      split: num(ui.split, 28, 68) ?? d.ui.split,
    },
  };
}

function isFamily(v: unknown): v is Family {
  const f = obj(v);
  const cut = (c: unknown) => typeof obj(c).css === "string" && typeof obj(c).weight === "number" && typeof obj(c).cssWeight === "number";
  const axis = (a: unknown) => typeof obj(a).tag === "string" && typeof obj(a).min === "number" && typeof obj(a).max === "number";
  return typeof f.id === "string" && Array.isArray(f.cuts) && f.cuts.length > 0 && f.cuts.every(cut) && (f.axes === undefined || (Array.isArray(f.axes) && f.axes.every(axis)));
}
