import { describe, expect, it } from "vitest";
import { contrast, harmonyColors, hexToHsl, hslToHex, parseHex, readable } from "../src/color";

const hue = (hex: string) => Math.round(hexToHsl(hex)[0]);

describe("color math", () => {
  it("round-trips a hex color through HSL", () => {
    for (const hex of ["#ff657a", "#9cd1bb", "#282a3a", "#ffffff", "#000000"]) expect(hslToHex(...hexToHsl(hex))).toBe(hex);
  });
  it("matches the WCAG contrast extremes", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#777777")).toBe(1);
  });
  it("accepts hex with or without the hash and in short form, and rejects the rest", () => {
    expect(parseHex("FF657A")).toBe("#ff657a");
    expect(parseHex(" #abc ")).toBe("#aabbcc");
    expect(parseHex("red")).toBeNull();
    expect(parseHex("#12345")).toBeNull();
  });
  it("moves lightness until text passes AA on dark and light pages", () => {
    expect(contrast(readable("#402050", "#282a3a"), "#282a3a")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(readable("#ffee99", "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(readable("#ffffff", "#000000")).toBe("#ffffff");
  });
});

describe("harmonies", () => {
  const at = (harmony: Parameters<typeof harmonyColors>[0]["harmony"]) => harmonyColors({ h: 20, s: 80, l: 50, harmony }).map(hue);
  it("places each harmony's hues at the planned angles", () => {
    expect(at("none")).toEqual([20]);
    expect(at("analogous")).toEqual([20, 350, 50]);
    expect(at("complementary")).toEqual([20, 200]);
    expect(at("split")).toEqual([20, 170, 230]);
    expect(at("triadic")).toEqual([20, 140, 260]);
    expect(at("tetradic")).toEqual([20, 80, 200, 260]);
    expect(at("square")).toEqual([20, 110, 200, 290]);
  });
  it("keeps one hue in a monochromatic set", () => {
    const set = harmonyColors({ h: 20, s: 80, l: 50, harmony: "mono" });
    expect(new Set(set).size).toBe(5);
    for (const c of set) expect(Math.abs(hue(c) - 20)).toBeLessThanOrEqual(2);
  });
});
