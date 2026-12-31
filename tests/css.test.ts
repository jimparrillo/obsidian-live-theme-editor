import { describe, expect, it } from "vitest";
import { className, snippet, switchedRules } from "../src/css";
import { ELEMENTS } from "../src/elements";
import { declare } from "../src/resolve";
import { families, settings, theme } from "./helpers";

describe("styles", () => {
  it("has a switched rule for every declaration the resolver can make", () => {
    const rules = switchedRules();
    for (const e of ELEMENTS) {
      const o = { f: "Roboto Flex", w: 500, i: true, s: 1.2, a: { wdth: 80, GRAD: 10 }, t: "sentence" as const, sc: true, c: { dark: "#123456" } };
      for (const d of declare(settings({ [e.id]: o }), theme(), families, "dark")) expect(rules).toContain(`.${className(d.id, d.prop)}.`);
    }
  });
  it("never reaches outside its own switch", () => {
    for (const line of switchedRules().split("\n").filter((l) => l.includes("{"))) expect(line).toMatch(/^body\.live-theme-editor-/);
  });
  it("exports literal values, with colors kept to their mode", () => {
    const css = snippet(settings({ h1: { f: "Roboto Flex", w: 640, c: { dark: "#ff657a", light: "#7852ee" } } }), theme(), families);
    expect(css).not.toContain("var(--live-theme-editor-h1");
    expect(css).toMatch(/theme-dark[^{]*h1[^{]*\{[^}]*#ff657a/);
    expect(css).toMatch(/theme-light[^{]*h1[^{]*\{[^}]*#7852ee/);
    expect(css.match(/(?<!-)font-weight: 640;/g)).toHaveLength(1);
  });
});

it("inline sizes hold inside headings, where the editor forces inherit", () => {
  expect(switchedRules()).toContain("font-size: var(--live-theme-editor-bold-font-size) !important;");
  expect(switchedRules()).not.toContain("font-size: var(--live-theme-editor-h1-font-size) !important;");
});

it("exports the exact fonts behind a width", () => {
  const css = snippet(settings({ h1: { f: "Mynor", w: 700, a: { wdth: 75 } } }), theme(), families);
  expect(css).toContain('@font-face { font-family: "LTE Mynor Condensed"; src: local("Mynor-BoldCondensed"); font-weight: 700; font-style: normal; }');
  expect(css).not.toContain('font-family: "LTE Mynor";');
});

it("exports sentence case only where a snippet can do it", () => {
  const css = snippet(settings({ h2: { t: "sentence" }, body: { t: "sentence" }, list: { t: "sentence" } }), theme(), families);
  expect(css).toMatch(/h2::first-letter[^{]*\{ text-transform: uppercase; \}/);
  expect(css).toContain(".markdown-rendered li:not(.task-list-item)::first-letter");
  expect(css).not.toMatch(/(cm-scroller|HyperMD-list-line)[^{]*\{ text-transform: lowercase/);
});
