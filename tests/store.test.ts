import { beforeEach, describe, expect, it } from "vitest";
import { Store } from "../src/store";
import { settings, theme } from "./helpers";

let s: Store;
const color = (id: string) => s.color(id);
beforeEach(() => {
  s = new Store(settings({}), theme());
  s.openWheel(true);
});

describe("one element, one color", () => {
  it("changes only the selected element", () => {
    s.select("h1"); s.turn(0, 200, 80);
    const h1 = color("h1");
    s.select("link"); s.turn(0, 230, 90); s.lightness(60); s.hex("#3366ff");
    expect(color("link")).toBe("#3366ff");
    expect(color("h1")).toBe(h1);
    expect(color("bold")).toBe("#eaf2f1");
  });
  it("never changes a color by choosing a harmony", () => {
    s.hex("#3366ff");
    for (const h of ["triadic", "mono", "none", "square"] as const) { s.harmony(h); expect(color("h1")).toBe("#3366ff"); }
  });
  it("returns to None from any harmony", () => {
    s.harmony("triadic"); expect(s.swatches()).toHaveLength(3);
    s.harmony("none"); expect(s.swatches()).toEqual([color("h1")]);
  });
  it("keeps harmony swatches in place while moving between elements", () => {
    s.hex("#3366ff"); s.harmony("triadic");
    const set = s.swatches();
    s.select("h2"); s.useSwatch(1); s.select("h3"); s.useSwatch(2);
    expect(s.swatches()).toEqual(set);
    expect([color("h1"), color("h2"), color("h3")]).toEqual(set);
  });
  it("loads a palette without recoloring anything, and can return to it", () => {
    s.loadPalette(["#111111", "#222222"]);
    expect(color("h1")).toBe("#eaf2f1");
    s.harmony("triadic"); s.harmony("saved");
    expect(s.swatches()).toEqual(["#111111", "#222222"]);
  });
  it("clears only the color with back to theme", () => {
    s.patch("size", { s: 2 }); s.hex("#3366ff"); s.clearColor();
    expect(s.data.elements.h1).toEqual({ s: 2 });
  });
});

describe("suggested assignments", () => {
  beforeEach(() => { s.hex("#3366ff"); s.harmony("triadic"); s.suggest(); });
  it("moves every assigned color while previewing, and none after keeping", () => {
    const before = [color("h1"), color("h2")];
    s.turn(0, 10, 80);
    expect([color("h1"), color("h2")]).not.toEqual(before);
    s.keep();
    const h2 = color("h2");
    s.select("h1"); s.turn(0, 100, 80);
    expect(color("h2")).toBe(h2);
  });
  it("goes back exactly, even after keep and undo", () => {
    s.keep(); s.undo();
    expect(s.previewing).toBe(true);
    s.drop();
    expect(s.previewing).toBe(false);
    expect(s.data.elements).toEqual({ h1: { c: { dark: "#3366ff" } } });
    s.loadPalette(["#111111"]);
    expect(color("h2")).toBe("#eaf2f1");
  });
  it("saves the state from before an unconfirmed preview", () => {
    expect(s.snapshot().elements).toEqual({ h1: { c: { dark: "#3366ff" } } });
  });
  it("undoing the suggestion ends the preview", () => {
    s.undo();
    expect(s.previewing).toBe(false);
    expect(color("h2")).toBe("#eaf2f1");
  });
  it("suggests text colors that pass AA against the page", () => {
    s.keep();
    for (const id of ["h1", "h2", "link", "tag"]) expect(s.contrast(id)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("history", () => {
  it("joins one drag into one undo step", () => {
    for (let h = 0; h < 50; h += 5) s.turn(0, h, 80);
    s.undo();
    expect(color("h1")).toBe("#eaf2f1");
  });
  it("undoes a deleted palette", () => {
    s.savePalette("Woodcut"); s.deletePalette(0); s.undo();
    expect(s.data.palettes.map((p) => p.name)).toEqual(["Woodcut"]);
  });
  it("drops axes a new font doesn't have and limits the rest", () => {
    s.patch("a", { a: { GRAD: 100, wdth: 150 } });
    s.setFont("Other", [{ tag: "wdth", name: "Width", min: 75, def: 100, max: 125, hidden: false }]);
    expect(s.data.elements.h1).toMatchObject({ f: "Other", a: { wdth: 125 } });
  });
  it("removes an element's entry once nothing is set", () => {
    s.patch("i", { i: true }); s.patch("i2", { i: undefined });
    expect(s.data.elements.h1).toBeUndefined();
  });
});

describe("palette files", () => {
  it("imports what it exports and rejects anything else", () => {
    s.hex("#3366ff"); s.savePalette("Blue");
    const json = s.exportPalettes();
    s.deletePalette(0);
    expect(s.importPalettes(json)).toBe(1);
    expect(s.data.palettes[0]).toEqual({ name: "Blue", colors: ["#3366ff"] });
    expect(s.importPalettes("{nope")).toBe(0);
    expect(s.importPalettes('[{"name":"x","colors":["javascript:1"]}]')).toBe(0);
  });
});

describe("type edits made while a palette is being previewed", () => {
  const previewing = () => {
    const s = new Store(settings({ h1: { c: { dark: "#123456" } } }), theme());
    s.suggest();
    s.select("h1");
    s.patch("", { w: 700 });
    s.savePalette("Kept");
    return s;
  };
  it("are saved, with the colors from before the preview", () => {
    const saved = previewing().snapshot();
    expect(saved.elements).toEqual({ h1: { w: 700, c: { dark: "#123456" } } });
    expect(saved.palettes.map((p) => p.name)).toEqual(["Kept"]);
  });
  it("survive going back", () => {
    const s = previewing();
    s.drop();
    expect(s.data.elements).toEqual({ h1: { w: 700, c: { dark: "#123456" } } });
    expect(s.data.palettes).toHaveLength(1);
  });
});
