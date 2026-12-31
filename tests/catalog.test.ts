import { describe, expect, it, vi } from "vitest";
import { packFonts, readCatalog, unpackFonts } from "../src/catalog";
import { FontBook } from "../src/fontbook";
import { repair } from "../src/settings";

const files = [
  { family: "Meta Pro", style: "Book", postscriptName: "MetaPro-Book" },
  { family: "Meta Pro", style: "Bold", postscriptName: "MetaPro-Bold" },
  { family: "Meta Pro Cond", style: "Book", postscriptName: "MetaProCond-Book" },
  { family: "Roboto Flex", style: "Regular", postscriptName: "RobotoFlex" },
];
const wdth = { tag: "wdth", name: "Width", min: 25, def: 100, max: 151, hidden: false };
const catalog = packFonts(files, new Set(["Roboto Flex"]), new Map([["Roboto Flex", { axes: [wdth], instances: [] }]]));

/** A device without a font list, where `installed` fonts answer to their exact names and `named` to their family names. */
const device = (installed: string[], named: string[] = []) => {
  vi.stubGlobal("createEl", () => ({ getContext: () => ({ font: "", measureText(this: { font: string }) { return { width: named.some((n) => this.font.includes(`"${n}"`)) ? 50 : 10 }; } }) }));
  return {
    FontFace: class {
      constructor(_: string, private src: string) {}
      load() { return installed.some((n) => this.src === `local("${n}")`) ? Promise.resolve(this) : Promise.reject(new Error("missing")); }
    },
  } as unknown as Window;
};

describe("font catalog", () => {
  it("survives being saved and read back", () => {
    const back = unpackFonts(readCatalog(JSON.parse(JSON.stringify(catalog)))!);
    expect(back.files).toEqual(files);
    expect([...back.apart]).toEqual(["Roboto Flex"]);
    expect(back.variable.get("Roboto Flex")?.axes).toEqual([wdth]);
  });

  it("is dropped when damaged, without losing other settings", () => {
    expect(readCatalog("nope")).toBeUndefined();
    expect(readCatalog({ faces: [] })).toBeUndefined();
    expect(repair({ catalog: { faces: [3] }, elements: { h1: { w: 700 } } })).toMatchObject({ elements: { h1: { w: 700 } } });
    expect(unpackFonts(readCatalog({ faces: catalog.faces, variable: { "Roboto Flex": "{bad" } })!).variable.size).toBe(0);
    expect(repair({ catalog }).catalog).toEqual(catalog);
  });

  it("lists only the fonts this device has, with their widths", async () => {
    const book = new FontBook([]);
    expect(await book.load(device(["MetaPro-Book", "MetaProCond-Book"]), catalog)).toBe("catalog");
    expect(book.families.map((f) => f.id)).toEqual(["Meta Pro"]);
    expect(book.families[0].cuts.map((c) => [c.widthName, c.name])).toEqual([["Condensed", "Book"], ["Normal", "Book"]]);
  });

  it("falls back to family names where exact names don't work", async () => {
    const book = new FontBook([]);
    await book.load(device([], ["Meta Pro"]), catalog);
    expect(book.families.map((f) => f.id)).toEqual(["Meta Pro"]);
    expect(book.families[0].cuts.map((c) => [c.name, c.exact])).toEqual([["Book", undefined], ["Bold", undefined]]);
  });

  it("keeps variable axes", async () => {
    const book = new FontBook([]);
    await book.load(device(["RobotoFlex"]), catalog);
    expect(book.get("Roboto Flex")?.axes).toEqual([wdth]);
  });

  it("saves the full details, not only what this device has", async () => {
    const book = new FontBook([]);
    await book.load(device(["MetaPro-Book"]), catalog);
    expect(book.details("Meta Pro")?.cuts).toHaveLength(3);
  });

  it("leaves saved details alone when nothing in the catalog is found", async () => {
    const saved = [{ id: "Askan", cuts: [] }];
    const book = new FontBook(saved);
    expect(await book.load(device([]), catalog)).toBeNull();
    expect(book.families).toBe(saved);
  });
});
