import type { Axis, Instance } from "./fvar";

/** One real font in a family: a weight, at one width, in one version. */
export interface Cut {
  name: string;
  /** The installed family it belongs to, as CSS knows it. */
  css: string;
  weight: number;
  cssWeight: number;
  upright: boolean;
  italic: boolean;
  /** 100 is normal. Smaller is narrower, on the scale CSS uses for font-stretch. */
  width: number;
  widthName: string;
  /** Any other design the family offers, such as "Caption" or "Display". Empty for the main one. */
  version: string;
  /** Exact font names, upright and italic. */
  exact?: { upright?: string; italic?: string };
}

export interface Family {
  id: string;
  cuts: Cut[];
  axes?: Axis[];
  instances?: Instance[];
  /** Has small capitals of its own. Unknown until the font's file is read. */
  smallCaps?: boolean;
}

export interface LocalFont {
  family: string;
  style: string;
  postscriptName?: string;
}

// Compound names come first, so "Extra Light" isn't read as "Light".
const WEIGHTS: [string, string, number][] = [
  ["ultra[ -]?light", "UltraLight", 150],
  ["(?:extra|x)[ -]?light", "ExtraLight", 200],
  ["(?:semi|demi)[ -]?light", "SemiLight", 350],
  ["(?:semi|demi)[ -]?bold", "SemiBold", 600],
  ["(?:extra|x)[ -]?bold", "ExtraBold", 800],
  ["ultra[ -]?bold", "UltraBold", 850],
  ["(?:extra|ultra|x)[ -]?(?:black|heavy)", "ExtraBlack", 950],
  ["hairline", "Hairline", 50],
  ["thin", "Thin", 100],
  ["light", "Light", 300],
  ["book|buch", "Book", 380],
  ["regular|reg|roman|normal|plain", "Regular", 400],
  ["medium|medi|med", "Medium", 500],
  ["semi|demi", "SemiBold", 600],
  ["bold", "Bold", 700],
  ["heavy", "Heavy", 860],
  ["black", "Black", 900],
  ["ultra", "Ultra", 930],
  ["fat", "Fat", 980],
];
const WIDTHS: [string, string, number][] = [
  ["ultra[ -]?(?:compressed|condensed|cond|cn|narrow)", "Ultra ", 50],
  ["extra[ -]?compressed", "Extra ", 53],
  ["extra[ -]?(?:condensed|cond|cn)", "Extra ", 62.5],
  ["extra[ -]?narrow", "Extra ", 65],
  ["semi[ -]?(?:condensed|cond|cn|narrow)", "Semi ", 87.5],
  ["semi[ -]?(?:expanded|extended|extd|ext|ex|wide)", "Semi ", 112.5],
  ["extra[ -]?(?:expanded|extended|extd|ext|ex)", "Extra ", 150],
  ["extra[ -]?wide", "Extra ", 140],
  ["ultra[ -]?(?:expanded|extended|extd|ext|ex|wide)", "Ultra ", 200],
  ["compressed", "", 56],
  ["compact", "", 60],
  ["condensed|cond|cn", "", 75],
  ["narrow", "", 80],
  ["slim", "", 90],
  ["wide", "", 115],
  ["expanded|extended|extd|ext|ex", "", 125],
];
const FULL: [RegExp, string][] = [
  [/compressed$/i, "Compressed"], [/compact$/i, "Compact"], [/(condensed|cond|cn)$/i, "Condensed"], [/narrow$/i, "Narrow"],
  [/slim$/i, "Slim"], [/wide$/i, "Wide"], [/expanded$/i, "Expanded"], [/(extended|extd|ext|ex)$/i, "Extended"],
];
const ITALIC = /\b(italic|ital|it|kursiv|oblique|oblq|obl)\b/i;

interface Found {
  name: string;
  value: number;
  rest: string;
}

/** Finds a weight or width in a style name and returns what is left without it. */
function take(words: string, table: [string, string, number][], atEnd = false): Found | null {
  for (const [pattern, name, value] of table) {
    const hit = new RegExp(`\\b(?:${pattern})\\b${atEnd ? "$" : ""}`, "i").exec(words);
    if (!hit) continue;
    const rest = `${words.slice(0, hit.index)} ${words.slice(hit.index + hit[0].length)}`.replace(/\s+/g, " ").trim();
    return { name: table === WIDTHS ? name + (FULL.find(([re]) => re.test(hit[0]))?.[1] ?? "") : name, value, rest };
  }
  return null;
}

interface Face {
  id: string;
  cut: Cut;
  slope: "upright" | "italic" | "oblique";
  exact?: string;
}

/**
 * Sorts installed fonts into families with every weight, width, and version they offer,
 * whether the maker put those in the family name or the style name.
 * Names in `apart` stay families of their own.
 */
export function groupFonts(fonts: LocalFont[], apart: ReadonlySet<string> = new Set()): Family[] {
  const names = new Set(fonts.map((f) => f.family));
  const shared = new Map<string, number>();
  for (const n of names) {
    const base = take(n, WEIGHTS, true)?.rest;
    if (base) shared.set(base, (shared.get(base) ?? 0) + 1);
  }
  /** "Cooper Black" alone is a name, not a weight. A sibling is what makes it one. */
  const byWeight = (family: string) => {
    const part = take(family, WEIGHTS, true);
    return part?.rest && !apart.has(family) && (names.has(part.rest) || (shared.get(part.rest) ?? 0) > 1) ? part : null;
  };
  const bases = new Set([...names].map((n) => byWeight(n)?.rest ?? n));

  const faces = new Map<string, Face[]>();
  for (const { family, style, postscriptName } of fonts) {
    const part = byWeight(family);
    const base = part?.rest ?? family;
    const narrowed = apart.has(family) ? null : take(base, WIDTHS, true);
    const familyWidth = narrowed?.rest && bases.has(narrowed.rest) ? narrowed : null;
    const id = familyWidth?.rest ?? base;

    const words = style.replace(/_/g, " ").replace(/^\d\d (?=\D)/, "");
    const slope = ITALIC.exec(words)?.[1].toLowerCase();
    const plain = words.replace(ITALIC, " ").replace(/\s+/g, " ").trim();
    const styleWidth = take(plain, WIDTHS);
    const styleWeight = take(styleWidth?.rest ?? plain, WEIGHTS);
    const width = styleWidth ?? familyWidth;
    // A family such as "Askan Light" can still hold its own bold.
    const heavier = part && styleWeight && styleWeight.value >= 600 && part.value < 600;
    const weight = part && !heavier ? part : styleWeight;
    const cut: Cut = {
      name: weight?.name ?? "Regular",
      css: family,
      weight: weight?.value ?? 400,
      cssWeight: part ? (heavier ? 700 : 400) : (weight?.value ?? 400),
      upright: !slope,
      italic: !!slope,
      width: width?.value ?? 100,
      widthName: width?.name ?? "Normal",
      version: styleWeight?.rest ?? styleWidth?.rest ?? plain,
    };
    const list = faces.get(id) ?? [];
    faces.set(id, list);
    list.push({ id, cut, slope: !slope ? "upright" : slope.startsWith("o") ? "oblique" : "italic", exact: postscriptName });
  }
  return [...faces].map(([id, list]) => ({ id, cuts: join(list) })).sort((a, b) => a.id.localeCompare(b.id));
}

const place = (c: Cut) => `${c.width}|${c.weight}|${c.version}`;

/** Pairs each upright with its italic. */
function join(faces: Face[]): Cut[] {
  // A leftover word that no other font clashes with, such as "No. 18" on the only condensed, is just part of its name.
  for (const word of new Set(faces.map((f) => f.cut.version))) {
    if (!word) continue;
    const taken = new Set(faces.filter((f) => f.cut.version !== word).map((f) => `${f.cut.width}|${f.cut.weight}|${f.cut.italic}`));
    const mine = faces.filter((f) => f.cut.version === word);
    if (!mine.some((f) => taken.has(`${f.cut.width}|${f.cut.weight}|${f.cut.italic}`))) for (const f of mine) f.cut.version = "";
  }
  const cuts = new Map<string, Cut>();
  // A true italic is kept over an oblique of the same weight.
  for (const { cut, slope, exact } of [...faces].sort((a, b) => Number(a.slope === "oblique") - Number(b.slope === "oblique"))) {
    const key = place(cut);
    const found = cuts.get(key) ?? { ...cut };
    cuts.set(key, found);
    found.upright ||= cut.upright;
    found.italic ||= cut.italic;
    if (exact) found.exact = { [slope === "upright" ? "upright" : "italic"]: exact, ...found.exact };
  }
  return [...cuts.values()].sort((a, b) => a.width - b.width || a.weight - b.weight);
}

/** Fills in what details saved by an earlier version lack. */
export const completeCut = (c: Partial<Cut> & Pick<Cut, "css" | "weight" | "cssWeight">): Cut => ({ name: "Regular", upright: true, italic: false, width: 100, widthName: "Normal", version: "", ...c });

const distinct = <K extends string | number>(cuts: Cut[], of: (c: Cut) => K) => [...new Map(cuts.map((c) => [of(c), c])).values()];
export const widthsOf = (family: Family): Cut[] => distinct(family.cuts, (c) => c.width).sort((a, b) => a.width - b.width);
export const versionsOf = (family: Family): string[] => distinct(family.cuts, (c) => c.version).map((c) => c.version).sort();
export const weightsOf = (family: Family, like: Cut): Cut[] => family.cuts.filter((c) => c.width === like.width && c.version === like.version);

/** Keeps a font's name from ending the CSS string it goes in. */
export const quoteless = (s: string) => s.replace(/["\\\n]/g, "");

/** The CSS name and weight that reach a cut. Exact fonts get a name of their own, since browsers can't tell most widths apart. */
export function reach(family: Family, cut: Cut): { css: string; weight: number } {
  if (!cut.exact) return { css: cut.css, weight: cut.cssWeight };
  return { css: quoteless(["LTE", family.id, cut.width === 100 ? "" : cut.widthName, cut.version].filter(Boolean).join(" ")), weight: cut.weight };
}

export interface ExactFace {
  css: string;
  src: string;
  weight: string;
  style: "normal" | "italic";
}

/** The fonts behind the names that `reach` returns. */
export function exactFaces(family: Family): ExactFace[] {
  return family.cuts.flatMap((cut) => {
    const { css, weight } = reach(family, cut);
    const face = (name: string | undefined, style: ExactFace["style"]) => (name ? [{ css, src: `local("${quoteless(name)}")`, weight: String(weight), style }] : []);
    return [...face(cut.exact?.upright, "normal"), ...face(cut.exact?.italic, "italic")];
  });
}

export function familyNames(stack: string): string[] {
  return (stack.match(/"[^"]*"|'[^']*'|[^,]+/g) ?? []).map((n) => n.trim().replace(/^["']|["']$/g, "")).filter((n) => n && n !== "??");
}

export interface Hit {
  family: Family;
  cut: Cut;
  /** The name stands for this one cut, as "Askan ExtraLight" does, and not for a whole family. */
  single: boolean;
}

/** The first font in a CSS stack that is installed here. */
export function findFace(families: Family[], stack: string): Hit | null {
  for (const name of familyNames(stack).map((n) => n.toLowerCase())) {
    for (const family of families) {
      const cuts = family.cuts.filter((c) => c.css.toLowerCase() === name);
      if (!cuts.length) continue;
      const cut = cuts.find((c) => c.weight === 400 && c.width === 100 && !c.version) ?? nearestCut({ ...family, cuts }, 400);
      return { family, cut, single: cut.cssWeight !== cut.weight };
    }
  }
  return null;
}

export interface Wanted {
  width?: number;
  version?: string;
  italic?: boolean;
}

/** The closest real cut: same version and width first, then weight. Ties go to the heavier one, so emphasis stays visible. */
export function nearestCut(family: Family, weight: number, { width = 100, version = "", italic = false }: Wanted = {}): Cut {
  const prefer = (cuts: Cut[], test: (c: Cut) => boolean) => (cuts.some(test) ? cuts.filter(test) : cuts);
  let cuts = prefer(family.cuts, (c) => c.version === version);
  const gap = Math.min(...cuts.map((c) => Math.abs(c.width - width)));
  cuts = cuts.filter((c) => Math.abs(c.width - width) === gap);
  if (!italic) cuts = prefer(cuts, (c) => c.upright);
  return cuts.reduce((best, c) => (Math.abs(c.weight - weight) <= Math.abs(best.weight - weight) ? c : best));
}
