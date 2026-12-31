import type { ElementStyle } from "./settings";

/** The first profile. It can be renamed but not deleted, so every device always has one to use. */
export const MAIN = "main";
export const NAME_LENGTH = 40;

export interface Profile {
  name: string;
  elements: Record<string, ElementStyle>;
}
export type Profiles = Record<string, Profile>;

/** The form of a new profile's id, which is also what saved ones must look like. */
const ID = /^p[0-9a-z]{1,30}$/;
const KEY = "profile:";
export const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Reads profiles from a data file. The first one is where versions without profiles kept their only settings. */
export function readProfiles(raw: Record<string, unknown>, read: (elements: unknown) => Profile["elements"]): Profiles {
  const name = (v: unknown, or: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, NAME_LENGTH) : or);
  const profiles: Profiles = { [MAIN]: { name: name(raw.mainName, "Main"), elements: read(raw.elements) } };
  for (const [key, value] of Object.entries(raw)) {
    const id = key.startsWith(KEY) ? key.slice(KEY.length) : "";
    if (!ID.test(id) || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const saved = value as Record<string, unknown>;
    profiles[id] = { name: name(saved.name, "Profile"), elements: read(saved.elements) };
  }
  return profiles;
}

/** Each profile gets a top-level key, because Obsidian Sync merges plugin settings by key. */
export function writeProfiles(profiles: Profiles): Record<string, unknown> {
  const { [MAIN]: main, ...others } = profiles;
  return { elements: main.elements, mainName: main.name, ...Object.fromEntries(Object.entries(others).map(([id, p]) => [KEY + id, p])) };
}

/** A file without `mainName` was saved by a version that drops other profiles, so theirs come from `known`. */
export function profilesFrom(raw: unknown, known: Profiles, read: (raw: Record<string, unknown>) => Profiles): Profiles {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return known;
  const file = raw as Record<string, unknown>;
  const found = read(file);
  return typeof file.mainName === "string" ? found : { ...known, ...found, [MAIN]: { name: known[MAIN]?.name ?? found[MAIN].name, elements: found[MAIN].elements } };
}

/** Compares settings without regard to key order or missing values. */
export function sameContent(a: unknown, b: unknown): boolean {
  const sorted = (_: string, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v;
  return JSON.stringify(a, sorted) === JSON.stringify(b, sorted);
}

/**
 * Joins this device's profiles with the file's. `base` is what both started from,
 * so a profile changed here since then wins, and any other follows the file.
 */
export function merge(mine: Profiles, file: Profiles, base: Profiles): Profiles {
  const out: Profiles = {};
  for (const id of new Set([...Object.keys(file), ...Object.keys(mine)])) {
    const here = mine[id] as Profile | undefined;
    const there = file[id] as Profile | undefined;
    const before = base[id] as Profile | undefined;
    if (here ? !sameContent(here, before) : false) out[id] = here as Profile;
    else if (there && (here || !before)) out[id] = there;
  }
  out[MAIN] ??= mine[MAIN];
  return out;
}

/** Why a name can't be used, or nothing if it can. */
export function nameProblem(name: string, profiles: Profiles, own?: string): string {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return "Enter a name.";
  return Object.entries(profiles).some(([id, p]) => id !== own && p.name.toLowerCase() === wanted) ? "Another profile has this name." : "";
}
