import { describe, expect, it, vi } from "vitest";
import { FontBook } from "../src/fontbook";
import { Store } from "../src/store";
import { families, flex, settings, theme } from "./helpers";

const askan = families.find((f) => f.id === "Askan")!;

const isHex = (c: string | undefined) => /^#[0-9a-f]{6}$/.test(c ?? "");

describe("a palette preview", () => {
  it("keeps real colors in both modes when the mode changes before Keep", () => {
    const s = new Store(settings({}), theme());
    s.suggest();
    const shown = s.color("h1");
    s.setTheme(theme(), "light");
    s.keep();
    expect(s.data.elements.h1.c?.dark).toBe(shown);
    for (const style of Object.values(s.data.elements)) for (const c of Object.values(style.c ?? {})) expect(isHex(c)).toBe(true);
  });
  it("exports real colors for both modes after undoing past a mode change", () => {
    const s = new Store(settings({}), theme());
    s.suggest(); s.suggest();
    s.setTheme(theme(), "light");
    s.undo();
    expect(Object.values(s.effective().elements).every((e) => Object.values(e.c ?? {}).every(isHex))).toBe(true);
  });
});

describe("settings arriving from another device", () => {
  it("replace an open preview and its undo steps", () => {
    const s = new Store(settings({}), theme());
    s.hex("#3366ff"); s.suggest();
    s.replace(settings({ h1: { c: { dark: "#112233" } } }));
    expect([s.previewing, s.canUndo]).toEqual([false, false]);
    expect(s.snapshot().elements.h1.c?.dark).toBe("#112233");
  });
  it("bring details of fonts chosen there", () => {
    const book = new FontBook([askan]);
    book.learn([flex]);
    expect(book.families.map((f) => f.id).sort()).toEqual(["Askan", "Roboto Flex"]);
    expect(book.details("Roboto Flex")).toBe(flex);
  });
});

describe("a typed font name", () => {
  it("loses CSS quotes and takes the installed spelling", () => {
    const book = new FontBook([askan]);
    expect(book.named(' "Meta Pro" ')).toBe("Meta Pro");
    expect(book.named("'askan'")).toBe("Askan");
    expect(book.named('""')).toBeUndefined();
  });
});

describe("a font file that never opens", () => {
  it("doesn't hold up choosing the font", async () => {
    vi.stubGlobal("window", globalThis);
    const file = { family: "Mynor", style: "Regular", postscriptName: "Mynor-Regular", blob: () => new Promise<Blob>(() => {}) };
    const book = new FontBook([]);
    await book.load({ queryLocalFonts: () => Promise.resolve([file]) } as unknown as Window);
    await expect(book.check("Mynor")).resolves.toBeUndefined();
  });
});
