import { describe, expect, it } from "vitest";
import { capitals, lineCapitals } from "../src/letters";
import { hasSmallCaps } from "../src/fvar";

/** Shows what a reader would see: everything small except the marked letters. */
const shown = (text: string, at: number[]) => [...text].map((c, i) => (at.includes(i) ? c.toUpperCase() : c.toLowerCase())).join("");
const sentence = (text: string) => shown(text, capitals(text));
const line = (text: string, before = "") => shown(text, lineCapitals(text, before));

describe("sentence case", () => {
  it("capitalizes each sentence and the word I", () => {
    expect(sentence("INK FIRST. then I'll PRINT! is it dry? yes")).toBe("Ink first. Then I'll print! Is it dry? Yes");
  });
  it("starts after quotes and brackets, but not after a leading number", () => {
    expect(sentence("“QUOTED” words")).toBe("“Quoted” words");
    expect(sentence("9 INCHES wide")).toBe("9 inches wide");
  });
  it("doesn't take an abbreviation or a decimal for the end of a sentence", () => {
    expect(sentence("Use ochre, e.g. YELLOW, at 1.5 parts")).toBe("Use ochre, e.g. yellow, at 1.5 parts");
  });
  it("works beyond English", () => {
    expect(sentence("ÉPREUVE finale")).toBe("Épreuve finale");
  });
  it("leaves web addresses alone", () => {
    expect(sentence("https://example.com")).toBe("https://example.com");
  });
});

describe("sentence case while editing", () => {
  it("looks past Markdown marks", () => {
    expect(line("## HEADING two")).toBe("## Heading two");
    expect(line("\t- NESTED item")).toBe("\t- Nested item");
    expect(line("12. **BOLD** start")).toBe("12. **Bold** start");
    expect(line("- [x] DONE task")).toBe("- [x] Done task");
    expect(line("> [!note] TITLE here")).toBe("> [!note] Title here");
  });
  it("marks the letter a link shows, not its hidden target", () => {
    expect(lineCapitals("- [[Sample|LINK text]]", "")).toEqual([11]);
    expect(lineCapitals("- [[Sample]] text", "")).toEqual([4]);
    expect(lineCapitals("See [the. Site](https://A.b. C)", "")).toEqual([0, 10]);
  });
  it("doesn't restart a sentence that runs over from the line above", () => {
    expect(line("OF COLORS matters", "so the order")).toBe("of colors matters");
    expect(line("- ITEM", "- another")).toBe("- Item");
    expect(line("NEXT one", "It ends here.")).toBe("Next one");
    expect(line("TEXT", "# Heading")).toBe("Text");
  });
});

describe("real small caps", () => {
  const u16 = (n: number) => [n >> 8, n & 255];
  const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 65535)];
  const tag = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const font = (feature: string) => new Uint8Array([...u32(0x10000), ...u16(1), 0, 0, 0, 0, 0, 0, ...tag("GSUB"), ...u32(0), ...u32(28), ...u32(18), ...u32(0x10000), ...u16(0), ...u16(10), ...u16(0), ...u16(1), ...tag(feature), ...u16(0)]).buffer;
  it("are read from the font's features", () => {
    expect(hasSmallCaps(font("smcp"))).toBe(true);
    expect(hasSmallCaps(font("liga"))).toBe(false);
    expect(hasSmallCaps(new ArrayBuffer(3))).toBe(false);
  });
});
