import { ELEMENTS } from "../src/elements";
import type { Family } from "../src/fonts";
import { groupFonts } from "../src/fonts";
import type { Baseline, Theme } from "../src/resolve";
import { defaults, type Settings } from "../src/settings";

const stack = '"Askan ExtraLight", Askan, serif';
const WEIGHTS: Record<string, number> = { h1: 700, h2: 680, bold: 600, tag: 500, ctitle: 600, th: 600 };
const SIZES: Record<string, number> = { h1: 42, h2: 38, code: 22.75, pre: 22.75 };

export function theme(): Theme {
  const base: Record<string, Baseline> = {};
  for (const e of ELEMENTS)
    base[e.id] = {
      family: e.id === "code" || e.id === "pre" ? '"Operator Mono Light", monospace' : stack,
      weight: WEIGHTS[e.id] ?? 400,
      italic: e.id === "italic",
      size: SIZES[e.id] ?? 26,
      letters: "none",
      smallCaps: false,
      color: e.id === "bg" ? "#282a3a" : "#eaf2f1",
    };
  return { base, boldStep: 200, palette: ["#ff657a", "#9cd1bb"], codeBackground: "#303241" };
}

export const flex: Family = {
  id: "Roboto Flex",
  cuts: [{ name: "Regular", css: "Roboto Flex", weight: 400, cssWeight: 400, upright: true, italic: false, width: 100, widthName: "Normal", version: "" }],
  axes: [
    { tag: "wght", name: "Weight", min: 100, def: 400, max: 1000, hidden: false },
    { tag: "wdth", name: "Width", min: 25, def: 100, max: 151, hidden: false },
    { tag: "slnt", name: "Slant", min: -10, def: 0, max: 0, hidden: false },
    { tag: "opsz", name: "Optical size", min: 8, def: 14, max: 144, hidden: false },
    { tag: "GRAD", name: "Grade", min: -200, def: 0, max: 150, hidden: false },
  ],
  instances: [],
};

const one = (family: string, ...styles: string[]) => styles.map((style) => ({ family, style }));
export const families: Family[] = [
  ...groupFonts([
    ...one("Askan ExtraLight", "Regular", "Italic"), ...one("Askan", "Regular", "Italic"),
    ...one("Askan Medium", "Regular"), ...one("Askan Bold", "Regular"),
    ...one("Operator Mono Light", "Light"), ...one("Operator Mono Medium", "Medium"),
    ...one("Meta Pro", "Regular"),
    ...["Regular", "Bold", "Condensed", "Bold Condensed", "Bold Condensed Italic"].map((style) => ({ family: "Mynor", style, postscriptName: `Mynor-${style.replace(/ /g, "")}` })),
  ]),
  flex,
];

export const settings = (elements: Settings["elements"]): Settings => ({ ...defaults(), elements, profiles: { main: { name: "Main", elements } } });
