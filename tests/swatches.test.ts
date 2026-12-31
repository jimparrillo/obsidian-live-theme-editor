import { beforeEach, describe, expect, it } from "vitest";
import { MAX_COLORS, repair, toFile } from "../src/settings";
import { Store } from "../src/store";
import { settings, theme } from "./helpers";

let s: Store;
beforeEach(() => { s = new Store(settings({}), theme()); s.openWheel(true); });

describe("saved swatches", () => {
  it("saves the element's color once, without changing any element", () => {
    s.hex("#3366ff");
    const before = s.snapshot().elements;
    expect([s.saveColor(), s.saveColor()]).toEqual([true, false]);
    expect(s.data.colors).toEqual(["#3366ff"]);
    expect(s.snapshot().elements).toEqual(before);
  });
  it("uses one on the selected element only", () => {
    s.hex("#3366ff"); s.saveColor(); s.select("link"); s.useColor(s.data.colors[0]);
    expect(s.color("link")).toBe("#3366ff");
    expect(Object.keys(s.data.elements).sort()).toEqual(["h1", "link"]);
  });
  it("stops at the limit", () => {
    for (let i = 0; i < MAX_COLORS + 2; i++) { s.hex(`#0000${String(i + 10)}`); s.saveColor(); }
    expect(s.data.colors).toHaveLength(MAX_COLORS);
  });
  it("removes one without recoloring elements that use it, and undo brings it back", () => {
    s.hex("#3366ff"); s.saveColor(); s.removeColor(0);
    expect([s.data.colors, s.color("h1")]).toEqual([[], "#3366ff"]);
    s.undo();
    expect(s.data.colors).toEqual(["#3366ff"]);
  });
  it("stays when switching profiles", () => {
    s.hex("#3366ff"); s.saveColor(); s.addProfile("Tablet");
    expect(s.data.colors).toEqual(["#3366ff"]);
  });
  it("survives saving and loading, and drops anything that isn't a color", () => {
    s.hex("#3366ff"); s.saveColor();
    expect(repair(JSON.parse(JSON.stringify(toFile(s.snapshot())))).colors).toEqual(["#3366ff"]);
    expect(repair({ version: 2, colors: ["#fff", "url(x)", 4, "#ffffff", ...Array.from({ length: 20 }, (_, i) => `#0000${i + 10}`)] }).colors).toHaveLength(MAX_COLORS);
    expect(repair({ version: 2, colors: ["#fff", "#ffffff"] }).colors).toEqual(["#ffffff"]);
    expect(repair({}).colors).toEqual([]);
  });
});
