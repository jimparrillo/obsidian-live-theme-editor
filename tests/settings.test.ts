import { describe, expect, it } from "vitest";
import { defaults, repair, toFile } from "../src/settings";

describe("loading saved settings", () => {
  it("starts clean with nothing saved", () => {
    expect(repair(null)).toEqual(defaults());
  });
  it("round-trips its own format", () => {
    const s = defaults();
    s.elements = { h1: { f: "Askan", w: 700, i: true, s: 1.5, a: { GRAD: 10 }, t: "sentence", sc: true, c: { dark: "#ff657a" } } };
    s.palettes = [{ name: "Woodcut", colors: ["#112233"] }];
    s.profiles.main.elements = s.elements;
    expect(repair(JSON.parse(JSON.stringify(toFile(s))))).toEqual(s);
  });
  it("drops damaged values and keeps the rest", () => {
    const s = repair({
      version: 1, paused: "yes",
      elements: { h1: { w: "bold", s: 1.5, t: "camel", sc: "yes", c: { dark: "blue", light: "#ABCDEF" } }, nope: { w: 400 }, h2: null },
      palettes: [{ name: 4, colors: ["#fff", "zzz"] }, "x"],
      wheel: { h: null, harmony: "None (one color)" }, ui: { selected: "zzz", split: 900 },
    });
    expect(s.elements).toEqual({ h1: { s: 1.5, c: { light: "#abcdef" } } });
    expect(s.palettes).toEqual([{ name: "Palette", colors: ["#ffffff"] }]);
    expect(s.wheel).toEqual(defaults().wheel);
    expect(s.ui.selected).toBe("h1");
    expect(s.ui.split).toBeLessThanOrEqual(70);
    expect(s.paused).toBe(false);
  });

  it("shows the sidebar icon unless it was turned off", () => {
    expect(repair({}).ribbon).toBe(true);
    expect(repair({ ribbon: "x" }).ribbon).toBe(true);
    expect(repair({ ribbon: false }).ribbon).toBe(false);
  });
});
