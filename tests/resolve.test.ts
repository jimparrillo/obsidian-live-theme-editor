import { describe, expect, it } from "vitest";
import { declare, resolve, toggleCase } from "../src/resolve";
import { groupFonts } from "../src/fonts";
import type { Settings } from "../src/settings";
import { families, settings, theme } from "./helpers";

const css = (elements: Settings["elements"], id: string, extra: Partial<Settings> = {}) =>
  Object.fromEntries(declare({ ...settings(elements), ...extra }, theme(), families, "dark").filter((d) => d.id === id).map((d) => [d.prop, d.value]));

describe("declarations", () => {
  it("changes nothing until a control is used", () => {
    expect(declare(settings({}), theme(), families, "dark")).toEqual([]);
    expect(declare(settings({ h1: {} }), theme(), families, "dark")).toEqual([]);
  });
  it("emits only the property that was edited", () => {
    expect(css({ h1: { s: 2 } }, "h1")).toEqual({ "font-size": "calc(var(--font-preferred-size, var(--font-text-size)) * 2)" });
    expect(css({ h1: { i: true } }, "h1")).toEqual({ "font-style": "italic" });
  });
  it("sizes inline elements relative to the text around them, and body in pixels", () => {
    expect(css({ link: { s: 1.1 } }, "link")["font-size"]).toBe("1.1em");
    expect(css({ body: { s: 24 } }, "body")["font-size"]).toBe("24px");
  });
  it("uses only the current mode's color", () => {
    expect(css({ link: { c: { light: "#112233" } } }, "link")).toEqual({});
    expect(css({ link: { c: { dark: "#112233" } } }, "link")).toEqual({ color: "#112233" });
  });
  it("splits the accent color into Obsidian's three parts", () => {
    expect(css({ accent: { c: { dark: "#ff0000" } } }, "accent")).toEqual({ "accent-h": "0", "accent-s": "100%", "accent-l": "50%" });
  });
  it("picks a real cut when only the weight changes", () => {
    const d = css({ body: { w: 500 } }, "body");
    expect(d["font-family"]).toBe('"Askan Medium", "Askan ExtraLight", Askan, serif');
    expect(d["font-weight"]).toBe("400");
    expect(d["font-synthesis"]).toBe("small-caps");
  });
  it("gives bold text inside a static family a real bold cut", () => {
    const d = css({ body: { f: "Askan", w: 500 } }, "body");
    expect(d["strong-family"]).toContain('"Askan Bold"');
  });
  it("keeps headings bold when the body moves to a static cut", () => {
    expect(css({ body: { f: "Askan", w: 200, fo: "headings" } }, "h1")["font-family"]).toContain('"Askan Bold"');
    expect(css({ body: { f: "Askan", w: 200 } }, "quote")).toEqual({});
  });
  it("leaves synthetic styles alone when they are allowed", () => {
    expect(css({ body: { f: "Askan" } }, "body", { allowSynthetic: true })["font-synthesis"]).toBeUndefined();
  });
  it("applies variable axes with the matching CSS property", () => {
    const d = css({ h1: { f: "Roboto Flex", w: 437, a: { wdth: 75, GRAD: 40 } } }, "h1");
    expect(d["font-weight"]).toBe("437");
    expect(d["font-stretch"]).toBe("75%");
    expect(d["font-variation-settings"]).toBe('"GRAD" 40');
  });
  it("uses the slant axis for italic when there is no italic face", () => {
    expect(css({ h1: { f: "Roboto Flex", i: true } }, "h1")["font-style"]).toBe("oblique 10deg");
  });
  it("caps bold inside a variable font at the font's maximum", () => {
    expect(css({ body: { f: "Roboto Flex", w: 900 } }, "body")["strong-weight"]).toBe("1000");
  });
  it("merges an element's axes with the body's", () => {
    const d = css({ body: { f: "Roboto Flex", a: { GRAD: 50 }, fo: "headings" }, h1: { a: { opsz: 100 } } }, "h1");
    expect(d["font-variation-settings"]).toBe('"GRAD" 50, "opsz" 100');
  });
  it("clears the body's axes when an element uses another font", () => {
    const d = css({ body: { f: "Roboto Flex", a: { GRAD: 50, wdth: 75 } }, h1: { f: "Meta Pro" } }, "h1");
    expect(d["font-variation-settings"]).toBe("normal");
    expect(d["font-stretch"]).toBe("100%");
  });
  it("still names a font that this device doesn't have", () => {
    expect(css({ h1: { f: "Missing Sans", w: 600 } }, "h1")).toMatchObject({ "font-family": '"Missing Sans", "Askan ExtraLight", Askan, serif', "font-weight": "600" });
  });
});

describe("widths of a static font", () => {
  it("uses the exact condensed font, for bold text inside it too", () => {
    const d = css({ body: { f: "Mynor", w: 400, a: { wdth: 75 } } }, "body");
    expect(d["font-family"]).toMatch(/^"LTE Mynor Condensed", "Mynor", /);
    expect(d["strong-family"]).toMatch(/^"LTE Mynor Condensed"/);
    expect([d["font-weight"], d["strong-weight"], d["font-stretch"]]).toEqual(["400", "700", undefined]);
  });
  it("passes from body text to an element in the same font", () => {
    expect(css({ body: { f: "Mynor", a: { wdth: 75 }, fo: "headings" }, h2: { w: 700 } }, "h2")["font-family"]).toMatch(/^"LTE Mynor Condensed"/);
  });
  it("keeps a family name saved before its widths were joined", () => {
    const joined = groupFonts([{ family: "Futura", style: "Bold" }, { family: "Futura Cond", style: "Bold" }]);
    expect(resolve("h1", settings({ h1: { f: "Futura Cond", w: 700 } }), theme(), joined, "dark")).toMatchObject({ familyName: "Futura", cut: { width: 75, css: "Futura Cond" }, note: "" });
  });
});

describe("resolved values shown in the panel", () => {
  const r = (elements: Settings["elements"], id: string) => resolve(id, settings(elements), theme(), families, "dark");
  it("reports the true weight of a cut listed as its own family", () => {
    expect(r({}, "body")).toMatchObject({ weight: 200, size: 26, italic: false });
    expect(r({}, "h1").weight).toBe(700);
  });
  it("scales with the body size", () => {
    expect(r({ body: { s: 13, fo: "headings" } }, "h1").size).toBeCloseTo(21);
  });
  it("says when a font has no real bold or italic", () => {
    expect(r({ h1: { f: "Meta Pro", w: 700 } }, "h1").note).toMatch(/no true bold/);
    expect(r({ h1: { f: "Meta Pro", i: true } }, "h1").note).toMatch(/no true italic/);
  });
});

describe("letter case", () => {
  const toggle = (elements: Settings["elements"], id: string, choice: Parameters<typeof toggleCase>[1], t = theme()) => toggleCase(id, choice, settings(elements), t);
  it("combines small caps with one other case", () => {
    expect(css({ list: { sc: true } }, "list")).toEqual({ "font-variant-caps": "small-caps" });
    expect(css({ list: { sc: true, t: "title" } }, "list")).toEqual({ "text-transform": "capitalize", "first-letter": "capitalize", "font-variant-caps": "small-caps" });
    expect(css({ list: { sc: true, t: "upper" } }, "list")["font-variant-caps"]).toBe("all-small-caps");
  });
  it("lowercases for sentence case and keeps the marked letters large", () => {
    expect(css({ h2: { t: "sentence" } }, "h2")).toEqual({ "text-transform": "lowercase", "first-letter": "uppercase" });
  });
  it("turns off what is on, leaving nothing behind when the theme agrees", () => {
    expect(toggle({}, "h2", "upper")).toEqual({ t: "upper" });
    expect(toggle({ h2: { t: "upper" } }, "h2", "upper")).toEqual({ t: undefined });
    expect(toggle({ h2: { t: "upper" } }, "h2", "title")).toEqual({ t: "title" });
    expect(toggle({ h2: { sc: true } }, "h2", "small")).toEqual({ sc: undefined });
  });
  it("can turn off a case that comes from the theme or from body text", () => {
    const caps = theme();
    caps.base.h2.letters = "upper";
    expect(toggle({}, "h2", "upper", caps)).toEqual({ t: "none" });
    expect(toggle({ body: { sc: true, fo: "headings" } }, "h2", "small")).toEqual({ sc: false });
    expect(css({ body: { sc: true, fo: "headings" }, h2: { sc: false } }, "h2")["font-variant-caps"]).toBe("normal");
  });
  it("leaves code as typed when body text changes", () => {
    expect(resolve("code", settings({ body: { t: "upper", sc: true } }), theme(), families, "dark")).toMatchObject({ letters: "none", smallCaps: false });
  });
});
