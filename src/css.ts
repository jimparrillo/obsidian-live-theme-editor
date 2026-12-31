import { ELEMENTS, element, type ElementDef } from "./elements";
import { exactFaces, type ExactFace, type Family } from "./fonts";
import { declare, type Declaration, type Prop, type Theme } from "./resolve";
import type { Settings } from "./settings";

const PROPS: Prop[] = ["font-family", "font-weight", "font-style", "font-size", "font-stretch", "font-variation-settings", "font-synthesis", "strong-family", "strong-weight", "text-transform", "first-letter", "font-variant-caps", "color"];

export const className = (id: string, prop: Prop) => `live-theme-editor-${id}-${prop}`;
const variable = (id: string, prop: Prop) => `--${className(id, prop)}`;

/** Repeating a selector raises its rank above themes without using !important on text styles. */
const rank = (selector: string) => `body${selector.repeat(3)}`;
const list = (scope: string, selectors: string[]) => selectors.map((s) => `${scope} ${s}`).join(",\n");

/** The rules that put one value on one element. */
function rules(def: ElementDef, prop: Prop, value: string, scope: string): string[] {
  const block = (selector: string, body: string) => `${selector} { ${body} }`;
  if (prop.startsWith("accent-")) return [block(scope, `--${prop}: ${value} !important;`)];
  if (prop === "color") {
    const out: string[] = [];
    if (def.vars) out.push(block(scope, def.vars.map((v) => `${v}: ${value} !important;`).join(" ")));
    const targets = def.color ?? def.font;
    if (targets.length) out.push(block(list(scope, targets), `${def.id === "body" ? `--text-normal: ${value}; ` : ""}color: ${value};`));
    return out;
  }
  if (def.id === "body" && prop === "font-size") return [block(scope, `--font-text-size: ${value} !important;`)];
  if (prop === "font-weight") return [block(list(scope, def.font), `--font-weight: ${value}; font-weight: ${value};`)];
  if (prop === "strong-family" || prop === "strong-weight" || prop === "first-letter") return [block(list(scope, def.font), `--live-theme-editor-${prop}: ${value};`)];
  // Obsidian's editor forces inline text in headings to the heading's size.
  const force = prop === "font-size" && def.kind === "inline" ? " !important" : "";
  return [block(list(scope, def.font), `${prop}: ${value}${force};`)];
}

/** Bold text picks up the bold cut chosen by whichever block it sits in. */
const strongRule = (scope: string) =>
  `${list(scope, element("bold").font)} { font-family: var(--live-theme-editor-strong-family, inherit); font-weight: var(--live-theme-editor-strong-weight, calc(var(--font-weight) + var(--bold-modifier))); }`;

/** Letters that sentence case keeps large carry this class. The plugin adds it, except where a pseudo-element will do. */
export const CAPITAL = "live-theme-editor-capital";
const FIRST = [".inline-title::first-letter", ".image-captions-figure .image-captions-caption::first-letter"];
const AS_TYPED = ["code", ".cm-inline-code", ".HyperMD-codeblock", ".math", "mjx-container", ".cm-url", ".metadata-container"];
const caseRules = (scope: string) => [
  `${list(scope, [`.${CAPITAL}`, ...FIRST])} { text-transform: var(--live-theme-editor-first-letter, inherit); }`,
  `${list(scope, AS_TYPED.flatMap((s) => [`.markdown-rendered ${s}`, `.markdown-source-view.mod-cm6 ${s}`]))} { text-transform: none; font-variant-caps: normal; --live-theme-editor-first-letter: none; }`,
];

function propsOf(def: ElementDef): Prop[] {
  if (def.id === "accent") return ["accent-h", "accent-s", "accent-l"];
  if (def.kind === "color") return ["color"];
  return PROPS.filter((p) => def.kind === "block" || !p.startsWith("strong-"));
}

/** The fixed stylesheet. Blocks come before inline elements, so the inner element wins a tie. */
export function switchedRules(): string {
  const ordered = [...ELEMENTS].sort((a, b) => order(a) - order(b));
  const out = [strongRule("body.live-theme-editor-strong"), ...caseRules("body.live-theme-editor-case")];
  for (const def of ordered) for (const prop of propsOf(def)) out.push(...rules(def, prop, `var(${variable(def.id, prop)})`, rank(`.${className(def.id, prop)}`)));
  return out.join("\n");
}
const order = (e: ElementDef) => (e.id === "body" ? 0 : e.kind === "block" ? 1 : e.kind === "inline" ? 2 : 3);

export interface Applied {
  classes: string[];
  vars: Record<string, string>;
}

export function toApplied(declarations: Declaration[]): Applied {
  const classes = declarations.map((d) => className(d.id, d.prop));
  if (declarations.some((d) => d.prop === "strong-family")) classes.push("live-theme-editor-strong");
  if (declarations.some((d) => d.prop === "text-transform" || d.prop === "font-variant-caps")) classes.push("live-theme-editor-case");
  return { classes, vars: Object.fromEntries(declarations.map((d) => [variable(d.id, d.prop), d.value])) };
}

/** The exact fonts that a set of values refers to. */
export function facesFor(values: string[], families: Family[]): ExactFace[] {
  const used = values.filter((v) => v.startsWith('"LTE '));
  if (!used.length) return [];
  return families.flatMap((f) => (used.some((v) => v.includes(`"LTE ${f.id}`)) ? exactFaces(f) : [])).filter((face) => used.some((v) => v.startsWith(`"${face.css}"`)));
}

/**
 * Without the plugin, only a block's first letter can be found, and not in lists being edited.
 * Running text would lose its other capitals, so it stays as typed.
 */
function plainSentence(def: ElementDef): string[] {
  if (def.kind !== "block" || ["body", "quote", "ctext", "done", "foot"].includes(def.id)) return [];
  return def.font.flatMap((s) => (s.includes("HyperMD-list") ? [] : s.endsWith(" li") ? [`${s}:not(.task-list-item)`] : [s]));
}

/** A standalone snippet that keeps the look without the plugin. */
export function snippet(settings: Settings, theme: Theme, families: Family[]): string {
  const [dark, light] = (["dark", "light"] as const).map((mode) => declare(settings, theme, families, mode));
  const isColor = (d: Declaration) => d.prop === "color" || d.prop.startsWith("accent-");
  const shared = dark.filter((d) => !isColor(d));
  const out = ["/* Exported from Live Theme Editor. Change it there and export again: a new export replaces this file. */"];
  const write = (declarations: Declaration[], scope: string) => {
    for (const d of [...declarations].sort((a, b) => order(element(a.id)) - order(element(b.id)))) {
      const def = element(d.id);
      if (d.prop === "first-letter") continue;
      if (d.prop === "text-transform" && d.value === "lowercase") {
        const targets = plainSentence(def);
        if (targets.length) out.push(`${list(scope, targets)} { text-transform: lowercase; }`, `${list(scope, targets.map((s) => `${s}::first-letter`))} { text-transform: uppercase; }`);
      } else out.push(...rules(def, d.prop, d.value, scope));
    }
  };
  for (const f of facesFor(shared.map((d) => d.value), families)) out.push(`@font-face { font-family: "${f.css}"; src: ${f.src}; font-weight: ${f.weight}; font-style: ${f.style}; }`);
  if (shared.some((d) => d.prop === "strong-family")) out.push(strongRule("body"));
  if (shared.some((d) => d.prop === "text-transform" || d.prop === "font-variant-caps")) out.push(caseRules("body")[1]);
  if (shared.some((d) => d.value === "lowercase")) out.push("/* Sentence case here covers a heading's or item's first letter. Quotes, body text, tasks, and lists being edited need the plugin. */");
  write(shared, rank(":is(.theme-dark, .theme-light)"));
  write(dark.filter(isColor), rank(".theme-dark"));
  write(light.filter(isColor), rank(".theme-light"));
  return `${out.join("\n")}\n`;
}
