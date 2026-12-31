import { packFonts, unpackFonts, type Catalog, type Variable } from "./catalog";
import { groupFonts, type Family, type LocalFont } from "./fonts";
import { hasSmallCaps, readVariations } from "./fvar";

interface FontData {
  family: string;
  style: string;
  postscriptName: string;
  blob(): Promise<Blob>;
}
type FontWindow = Window & { queryLocalFonts?: () => Promise<FontData[]>; FontFace?: typeof FontFace };

/** Asks for many fonts at once without stalling a phone. */
const BATCH = 60;
/** How long a choice waits for its font file. Details that arrive later still count. */
const PATIENCE_MS = 1500;

/** The fonts on this device, with variable axes read from a font's file the first time they're needed. */
export class FontBook {
  loaded = false;
  /** Counts each new list, so menus know when to refill. */
  revision = 0;
  private files: FontData[] = [];
  private saved: Family[];
  private apart = new Set<string>();
  /** Everything in the catalog, including fonts this device lacks. */
  private all: Family[] = [];
  private checked = new Map<string, Promise<void>>();

  /** `families` starts as the saved details for fonts in use, so styles work before the list loads. */
  constructor(public families: Family[]) {
    this.saved = families;
  }

  /** Adds details saved by another device, until this device's own list loads. */
  learn(saved: Family[]): void {
    this.saved = [...saved, ...this.saved.filter((f) => !saved.some((s) => s.id === f.id))];
    if (!this.loaded) this.families = this.saved;
  }

  /** What is known about a font, even one this device lacks. */
  details(id: string): Family | undefined {
    return [this.all, this.families, this.saved].flatMap((list) => list.find((f) => f.id === id) ?? [])[0];
  }

  /** Reads a typed name, which may have quotes as in CSS, and matches it to the list. */
  named(typed: string): string | undefined {
    const name = typed.replace(/["\\\n]/g, "").trim().replace(/^'(.*)'$/, "$1").trim();
    return this.families.find((f) => f.id.toLowerCase() === name.toLowerCase())?.id ?? (name || undefined);
  }

  /** This device is known not to have a font. A typed name that no list mentions could still work. */
  lacks(id: string): boolean {
    return this.loaded && !this.get(id) && (this.files.length > 0 || this.all.some((f) => f.id === id));
  }

  get(id: string | undefined): Family | undefined {
    return this.families.find((f) => f.id === id);
  }

  /** Fills the list from this device or, where it doesn't share its fonts, from the catalog. Says which one worked. */
  async load(win: FontWindow, catalog?: Catalog): Promise<"device" | "catalog" | null> {
    if (await this.loadDevice(win)) return "device";
    return catalog && (await this.loadCatalog(win, catalog)) ? "catalog" : null;
  }

  /** What another device needs to find these fonts. Reads the axes of every variable family. */
  async catalog(): Promise<Catalog> {
    const files = this.files.filter((f) => !f.family.startsWith("."));
    const variable = new Map<string, Variable>();
    for (const file of new Map(files.map((f) => [f.family, f])).values()) {
      try {
        const data = await file.blob();
        const start = new TextDecoder("latin1").decode(await data.slice(0, 2048).arrayBuffer());
        // Font collections can be very large, so their axes are left out.
        const found = start.startsWith("ttcf") || !start.includes("fvar") ? null : readVariations(await data.arrayBuffer());
        if (found) variable.set(file.family, found);
      } catch {
        // An unreadable file is treated as a static font.
      }
    }
    return packFonts(files, this.apart, variable);
  }

  private async loadCatalog(win: FontWindow, catalog: Catalog): Promise<boolean> {
    const { files, apart, variable } = unpackFonts(catalog);
    const exact = new Set<string>();
    for (let i = 0; i < files.length; i += BATCH) {
      const batch = files.slice(i, i + BATCH);
      const has = await Promise.all(batch.map((f) => hasExact(win, f.postscriptName)));
      batch.forEach((f, j) => { if (has[j]) exact.add(f.postscriptName); });
    }
    const reached = new Set(files.filter((f) => exact.has(f.postscriptName)).map((f) => f.family));
    const byName = nameTest(win);
    const named = new Set([...new Set(files.map((f) => f.family))].filter((n) => !reached.has(n) && byName(n)));
    const here = files.flatMap((f): LocalFont[] => (exact.has(f.postscriptName) ? [f] : named.has(f.family) ? [{ family: f.family, style: f.style }] : []));
    if (!here.length) return false;
    const group = (list: LocalFont[]) => groupFonts(list, apart).map((f) => ({ ...f, ...variable.get(f.cuts[0].css) }));
    this.all = group(files);
    this.families = group(here);
    this.loaded = true;
    this.revision++;
    return true;
  }

  private async loadDevice(win: FontWindow): Promise<boolean> {
    if (!win.queryLocalFonts) return false;
    try {
      this.files = await win.queryLocalFonts();
    } catch {
      return false;
    }
    if (!this.files.length) return false;
    const known = new Map(this.families.map((f) => [f.id, f]));
    const files = this.files.filter((f) => !f.family.startsWith("."));
    // "Roboto" and "Roboto Condensed" can each be variable, with axes of their own, so those stay separate.
    const apart = new Set<string>();
    const joined = groupFonts(files).map((f) => [...new Set(f.cuts.map((c) => c.css))]).filter((names) => names.length > 1);
    await Promise.all(
      joined.map(async (names) => {
        const variable = await Promise.all(names.map((n) => this.isVariable(files.find((f) => f.family === n))));
        if (variable.some(Boolean)) for (const n of names) apart.add(n);
      })
    );
    this.families = groupFonts(files, apart).map((f) => {
      const old = known.get(f.id);
      return { ...f, ...(old?.axes ? { axes: old.axes, instances: old.instances } : {}), ...(old?.smallCaps !== undefined ? { smallCaps: old.smallCaps } : {}) };
    });
    this.apart = apart;
    this.checked.clear();
    this.loaded = true;
    this.revision++;
    return true;
  }

  isChecked(id: string): boolean {
    return !this.loaded || this.checked.has(id);
  }

  /** Reads the axes of one family, if it is variable. */
  check(id: string): Promise<void> {
    // A font file that never opens must not hold up the choice of that font.
    const pending = this.checked.get(id) ?? Promise.race([this.read(id), new Promise<void>((done) => window.setTimeout(done, PATIENCE_MS))]);
    this.checked.set(id, pending);
    return pending;
  }

  /** The table list sits at the start, so a few bytes rule out most static fonts. */
  private async isVariable(file: FontData | undefined): Promise<boolean> {
    try {
      const start = file ? new TextDecoder("latin1").decode(await (await file.blob()).slice(0, 2048).arrayBuffer()) : "";
      return start.startsWith("ttcf") || start.includes("fvar");
    } catch {
      return false;
    }
  }

  private async read(id: string): Promise<void> {
    const family = this.get(id);
    if (!family) return;
    const files = this.files.filter((f) => f.family === family.cuts[0].css);
    const file = files.find((f) => /^(regular|roman|book|normal)$/i.test(f.style)) ?? files[0];
    if (!file) return;
    try {
      const data = await file.blob();
      // Font collections can be very large, so those are read only when variable.
      const collection = (await data.slice(0, 4).text()) === "ttcf";
      if (!collection) family.smallCaps = hasSmallCaps(await data.arrayBuffer());
      if (!(await this.isVariable(file))) {
        delete family.axes;
        delete family.instances;
        return;
      }
      const found = readVariations(await data.arrayBuffer());
      if (found) Object.assign(family, found);
    } catch {
      // An unreadable file is treated as a static font.
    }
  }
}

/** Whether a font answers to its exact name, which is how a page can check for one it isn't told about. */
async function hasExact(win: FontWindow, name: string): Promise<boolean> {
  if (!name || !win.FontFace) return false;
  try {
    await new win.FontFace("LTE check", `local("${name.replace(/["\\\n]/g, "")}")`).load();
    return true;
  } catch {
    return false;
  }
}

/** Checks for a family by name: text set in it measures differently from text in the fallback. */
function nameTest(win: Window): (name: string) => boolean {
  const pen = win.document.createElement("canvas").getContext("2d");
  if (!pen) return () => false;
  const width = (font: string) => {
    pen.font = `72px ${font}`;
    return pen.measureText("mmMMWWlli&0gQ").width;
  };
  const plain = { monospace: width("monospace"), serif: width("serif") };
  return (name) => (["monospace", "serif"] as const).every((base) => width(`"${name.replace(/["\\\n]/g, "")}", ${base}`) !== plain[base]);
}
