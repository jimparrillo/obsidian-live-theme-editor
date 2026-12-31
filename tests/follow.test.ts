import { describe, expect, it } from "vitest";
import { snippet } from "../src/css";
import { declare, detach, resolve } from "../src/resolve";
import { fileProfiles, isLinked, repair, toFile, type Settings } from "../src/settings";
import { Store } from "../src/store";
import { families, settings, theme } from "./helpers";

type Els = Settings["elements"];
const r = (els: Els, id: string) => resolve(id, settings(els), theme(), families, "dark");
const css = (els: Els, id: string) => Object.fromEntries(declare(settings(els), theme(), families, "dark").filter((d) => d.id === id).map((d) => [d.prop, d.value]));
const BODY = { f: "Roboto Flex", w: 500, s: 13, i: true, a: { GRAD: 50 }, t: "upper", sc: true, c: { dark: "#112233" } } as const;
const LOOK = ["familyName", "weight", "italic", "size", "axes", "version", "letters", "smallCaps"] as const;
const look = (els: Els, id: string) => Object.fromEntries(LOOK.map((k) => [k, k === "size" ? Math.round(r(els, id).size * 100) : r(els, id)[k]]));

describe("body text and the rest of the note", () => {
  it("leaves headings, tables, and code blocks as the theme has them", () => {
    for (const id of ["h1", "h3", "th", "td", "foot", "pre"]) expect(look({ body: { ...BODY } }, id)).toEqual(look({}, id));
  });
  it("still reaches lists, quotes, and text inside a sentence", () => {
    for (const id of ["list", "quote", "ctext", "link", "italic"]) expect(r({ body: { ...BODY } }, id)).toMatchObject({ familyName: "Roboto Flex", size: 13 });
  });
  it("reaches only the groups chosen", () => {
    expect(r({ body: { ...BODY, fo: "" } }, "list").familyName).toBe("Askan");
    expect(r({ body: { ...BODY, fo: "headings" } }, "h1").size).toBeCloseTo(21);
  });
  it("says nothing about other elements until body text changes", () => {
    expect(css({}, "h1")).toEqual({});
    expect(css({ body: { fo: "" } }, "list")).toEqual({});
  });
  it("holds each inherited property at the theme's value, and only those", () => {
    expect(css({ body: { s: 13 } }, "h1")).toEqual({ "font-size": "42px" });
    expect(css({ body: { c: { dark: "#112233" } } }, "h1")).toEqual({ color: "#eaf2f1" });
    expect(css({ body: { w: 500 } }, "h1")).toMatchObject({ "font-family": '"Askan ExtraLight", Askan, serif', "font-weight": "700" });
    expect(css({ body: { t: "upper" } }, "h1")).toEqual({ "text-transform": "none", "first-letter": "none", "font-variant-caps": "normal" });
  });
  it("keeps an element's own size when body text is resized", () => {
    expect(css({ h1: { s: 2 }, body: { s: 13 } }, "h1")["font-size"]).toBe("52px");
    expect(css({ h1: { s: 2 } }, "h1")["font-size"]).toContain("calc(");
  });
  it("holds elements in the exported snippet too", () => {
    expect(snippet(settings({ body: { s: 13 } }), theme(), families)).toMatch(/h1[^{]*\{ font-size: 42px; \}/);
  });
});

describe("turning a link off", () => {
  const old: Els = { body: { ...BODY, fo: "headings,blocks,notes,code" }, h1: { s: 2, c: { dark: "#ff0000" } }, h2: { f: "Askan" } };
  it("keeps every element looking the same", () => {
    const next = detach(["h1", "h2", "h3", "td", "pre"], settings(old), theme(), families, "dark", "");
    // Code used to inherit the slant from the note, which resolve() doesn't report.
    expect(next.pre.i).toBe(true);
    for (const id of ["h1", "h2", "h3", "td"]) expect(look(next, id)).toEqual(look(old, id));
    expect([next.h1.c?.dark, next.h3.c?.dark]).toEqual(["#ff0000", "#112233"]);
    next.body = { ...next.body, s: 30, w: 200 };
    for (const id of ["h1", "h2", "h3", "td"]) expect(look(next, id)).toEqual(look(old, id));
  });
  it("adds nothing when body text was never changed", () => {
    expect(detach(["h1", "h2"], settings({ h1: { s: 2 }, body: {} }), theme(), families, "dark", "")).toMatchObject({ h1: { s: 2 } });
    expect(detach(["h2"], settings({ body: {} }), theme(), families, "dark", "").h2).toBeUndefined();
  });
  it("works from the store, with undo, and survives resetting body text", () => {
    const s = new Store(settings({ body: { s: 13 } }), theme());
    s.setFollows("headings", true, families);
    expect(resolve("h1", s.data, theme(), families, "dark").size).toBeCloseTo(21);
    s.setFollows("headings", false, families);
    expect(resolve("h1", s.data, theme(), families, "dark").size).toBeCloseTo(21);
    s.undo();
    s.select("h1"); s.patch("", { s: 3 });
    const size = resolve("h1", s.data, theme(), families, "dark").size;
    s.select("body"); s.resetElement();
    expect(s.data.elements.body).toEqual({ fo: "headings,blocks" });
    expect(size).toBeCloseTo(39);
  });
  it("reads the choice back safely", () => {
    const fo = (v: unknown) => repair({ version: 2, elements: { body: { fo: v } } }).elements.body?.fo;
    expect([fo(""), fo("blocks,nope,headings"), fo(3)]).toEqual(["", "headings,blocks", undefined]);
  });
});

describe("settings from an older version", () => {
  const v1 = { version: 1, mainName: "Main", elements: { body: { s: 13, w: 200 }, h1: { s: 2 } }, "profile:pa": { name: "Mobile", elements: { h2: { s: 1.5 } } } };
  const use = (raw: unknown, profile?: string) => { const s = new Store(repair(raw), theme(), profile); return { s, changed: s.settle(families) }; };
  it("keep their look and stop matching", () => {
    const before = repair(v1).elements;
    const { s, changed } = use(v1);
    const after = s.data.elements;
    expect([changed, after.body?.fo, s.settle(families), s.canUndo]).toEqual([true, "blocks", false, false]);
    for (const id of ["h1", "h2", "td", "list"]) expect(look(after, id)).toEqual(look(before, id));
    expect(look({ ...after, body: { ...after.body, s: 40 } }, "h1")).toEqual(look(before, "h1"));
  });
  it("keep the weight and slant that code used to inherit", () => {
    const { s } = use({ version: 1, elements: { body: { f: "Roboto Flex", w: 700, i: true } } });
    expect(s.data.elements.pre).toEqual({ w: 700, i: true });
    // One light weight looks the same either way, so nothing is added.
    expect(use({ version: 1, elements: { body: { w: 300 } } }).s.data.elements.pre).toBeUndefined();
  });
  it("leave other devices' profiles for those devices to update", () => {
    const two = { ...v1, "profile:pa": { name: "Mobile", elements: { body: { s: 20 } } } };
    const { s } = use(two);
    const file = JSON.parse(JSON.stringify(toFile(s.snapshot()))) as unknown;
    expect(repair(file).profiles.pa.elements.body).toEqual({ s: 20, fo: "all" });
    expect(use(file).changed).toBe(false);
    const { s: phone, changed } = use(file, "pa");
    expect([changed, look(phone.data.elements, "h1")]).toEqual([true, look({ body: { s: 20, fo: "all" } }, "h1")]);
  });
  it("don't undo the choice when an older device saves the file again", () => {
    const known = use(v1).s.snapshot().profiles;
    const { fo: _, ...body } = known.main.elements.body;
    expect(fileProfiles({ version: 1, mainName: "Main", elements: { ...known.main.elements, body } }, known).main).toEqual(known.main);
  });
  it("are left alone once converted", () => {
    const file = toFile(repair({ version: 2, elements: { body: { s: 13 } } }));
    expect([file.version, isLinked(file), (file.elements as Els).body.fo]).toEqual([2, false, undefined]);
  });
});
