import type { LocalFont } from "./fonts";
import type { Axis, Instance } from "./fvar";

export interface Variable {
  axes: Axis[];
  instances?: Instance[];
}

/**
 * The names of a computer's fonts, saved with the settings. Phones and tablets don't list their fonts,
 * so this tells them what to look for. Strings keep it small, since settings are saved with indents.
 */
export interface Catalog {
  /** One entry per family: its name, then a style and an exact name for each font, separated by tabs. */
  faces: string[];
  /** Families that aren't joined with a similarly named one. */
  apart: string[];
  /** Axes of variable families, as JSON. */
  variable: Record<string, string>;
}

const clean = (s: string) => s.replace(/\t/g, " ");

export function packFonts(files: LocalFont[], apart: ReadonlySet<string>, variable: ReadonlyMap<string, Variable>): Catalog {
  const families = new Map<string, string[]>();
  for (const { family, style, postscriptName = "" } of files) {
    const parts = families.get(family) ?? [clean(family)];
    families.set(family, parts);
    parts.push(clean(style), clean(postscriptName));
  }
  return { faces: [...families.values()].map((p) => p.join("\t")), apart: [...apart], variable: Object.fromEntries([...variable].map(([name, v]) => [name, JSON.stringify(v)])) };
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);

/** Accepts a catalog from saved settings, or nothing if it can't be used. */
export function readCatalog(raw: unknown): Catalog | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { faces, apart, variable } = raw as Record<string, unknown>;
  const kept = strings(faces);
  if (!kept.length) return undefined;
  const axes = variable && typeof variable === "object" ? Object.entries(variable).filter((e): e is [string, string] => typeof e[1] === "string") : [];
  return { faces: kept, apart: strings(apart), variable: Object.fromEntries(axes) };
}

function readVariable(json: string): Variable | null {
  try {
    const v = JSON.parse(json) as Partial<Variable> | null;
    const ok = Array.isArray(v?.axes) && v.axes.every((a) => typeof a?.tag === "string" && [a.min, a.def, a.max].every((n) => typeof n === "number"));
    return ok ? { axes: v.axes!, instances: Array.isArray(v.instances) ? v.instances : [] } : null;
  } catch {
    return null;
  }
}

export function unpackFonts(catalog: Catalog): { files: Required<LocalFont>[]; apart: Set<string>; variable: Map<string, Variable> } {
  const files = catalog.faces.flatMap((entry) => {
    const [family, ...rest] = entry.split("\t");
    return Array.from({ length: Math.floor(rest.length / 2) }, (_, i) => ({ family, style: rest[i * 2], postscriptName: rest[i * 2 + 1] }));
  });
  const variable = Object.entries(catalog.variable).flatMap(([name, json]) => {
    const v = readVariable(json);
    return v ? [[name, v] as const] : [];
  });
  return { files, apart: new Set(catalog.apart), variable: new Map(variable) };
}
