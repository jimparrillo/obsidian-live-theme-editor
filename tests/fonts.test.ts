import { describe, expect, it } from "vitest";
import { exactFaces, findFace, groupFonts, nearestCut, reach, versionsOf, weightsOf, widthsOf } from "../src/fonts";
import { readVariations } from "../src/fvar";

const f = (family: string, ...styles: string[]) => styles.map((style) => ({ family, style }));

describe("grouping installed fonts", () => {
  it("joins weights that are listed as separate families", () => {
    const [askan] = groupFonts([...f("Askan ExtraLight", "Regular", "Italic"), ...f("Askan", "Regular", "Italic"), ...f("Askan Medium", "Regular")]);
    expect(askan.id).toBe("Askan");
    expect(askan.cuts.map((c) => [c.name, c.css, c.weight, c.italic])).toEqual([
      ["ExtraLight", "Askan ExtraLight", 200, true],
      ["Regular", "Askan", 400, true],
      ["Medium", "Askan Medium", 500, false],
    ]);
  });
  it("selects a face inside one family by weight", () => {
    const [meta] = groupFonts(f("Meta Pro", "Regular", "Bold", "Bold Italic", "Black"));
    expect(meta.cuts.map((c) => [c.css, c.weight, c.cssWeight])).toEqual([["Meta Pro", 400, 400], ["Meta Pro", 700, 700], ["Meta Pro", 900, 900]]);
  });
  it("keeps lone names that only look like a weight or width", () => {
    const ids = groupFonts([...f("Cooper Black", "Regular"), ...f("Book Antiqua", "Regular"), ...f("Barlow Condensed", "Regular", "Bold")]).map((x) => x.id);
    expect(ids).toEqual(["Barlow Condensed", "Book Antiqua", "Cooper Black"]);
  });
  it("groups weight families even when no plain family exists", () => {
    const list = groupFonts([...f("Operator Mono Light", "Light", "Light Italic"), ...f("Operator Mono Book", "Book"), ...f("Operator Mono Medium", "Medium")]);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("Operator Mono");
    expect(list[0].cuts.map((c) => c.name)).toEqual(["Light", "Book", "Medium"]);
  });
  it("finds the first installed face in a font stack", () => {
    const list = groupFonts([...f("Askan ExtraLight", "Regular"), ...f("Askan", "Regular"), ...f("Inter", "Regular")]);
    const hit = findFace(list, '"??", "Askan ExtraLight", Askan, sans-serif');
    expect([hit?.family.id, hit?.cut.weight]).toEqual(["Askan", 200]);
    expect(findFace(list, "Nope, serif")).toBeNull();
  });
  it("picks the nearest real cut", () => {
    const [askan] = groupFonts([...f("Askan ExtraLight", "Regular"), ...f("Askan", "Regular"), ...f("Askan Bold", "Regular")]);
    expect(nearestCut(askan, 700).name).toBe("Bold");
    expect(nearestCut(askan, 260).name).toBe("ExtraLight");
  });
});

const shape = (fam: ReturnType<typeof groupFonts>[number]) => Object.fromEntries(widthsOf(fam).map((w) => [w.widthName, weightsOf(fam, { ...w, version: "" }).map((c) => c.name)]));

describe("widths", () => {
  it("reads widths from style names, in any word order", () => {
    const [mynor] = groupFonts(f("Mynor", "Light Compact", "ExtraBold Extra Condensed", "Regular Condensed", "Regular Condensed Italic", "Book", "Regular", "Medium Wide", "Black Expanded"));
    expect(shape(mynor)).toEqual({ Compact: ["Light"], "Extra Condensed": ["ExtraBold"], Condensed: ["Regular"], Normal: ["Book", "Regular"], Wide: ["Medium"], Expanded: ["Black"] });
    const [neusa] = groupFonts(f("Neusa", "Compact Bold", "Compact Italic", "Regular"));
    expect(shape(neusa)).toEqual({ Compact: ["Regular", "Bold"], Normal: ["Regular"] });
  });
  it("reads abbreviations and numbered styles", () => {
    expect(shape(groupFonts(f("Meta Pro", "Cond Medium", "Hairline", "Thin", "Regular"))[0])).toEqual({ Condensed: ["Medium"], Normal: ["Hairline", "Thin", "Regular"] });
    expect(shape(groupFonts(f("Univers", "39 Thin Ultra Condensed", "57 Condensed Oblique", "55 Roman", "93 Extra Black Extended"))[0])).toEqual({ "Ultra Condensed": ["Thin"], Condensed: ["Regular"], Normal: ["Regular"], Extended: ["ExtraBlack"] });
  });
  it("joins widths that are installed as separate families", () => {
    const list = groupFonts([...f("Clarendon", "Regular", "Bold"), ...f("Clarendon Narrow", "Bold"), ...f("Clarendon Extra Wide", "Light")]);
    expect(list.map((x) => x.id)).toEqual(["Clarendon"]);
    expect(shape(list[0])).toEqual({ Narrow: ["Bold"], Normal: ["Regular", "Bold"], "Extra Wide": ["Light"] });
  });
  it("leaves named families apart when asked", () => {
    const list = groupFonts([...f("Roboto", "Regular"), ...f("Roboto Condensed", "Regular")], new Set(["Roboto", "Roboto Condensed"]));
    expect(list.map((x) => x.id)).toEqual(["Roboto", "Roboto Condensed"]);
  });
  it("offers optical sizes as versions, and ignores leftovers that clash with nothing", () => {
    expect(versionsOf(groupFonts(f("Garamond", "Regular", "Caption", "Bold Italic Caption", "Light Display", "Display"))[0])).toEqual(["", "Caption", "Display"]);
    expect(versionsOf(groupFonts(f("Trade Gothic", "Bold", "Bold No. 2", "Condensed No. 18"))[0])).toEqual(["", "No. 2"]);
  });
  it("finds the nearest weight in the chosen width, and an upright unless italic is wanted", () => {
    const [meta] = groupFonts(f("Meta Pro", "Cond Black", "Cond Regular", "Regular", "Medium", "Bold Italic"));
    expect(nearestCut(meta, 700, { width: 75 })).toMatchObject({ name: "Black", width: 75 });
    expect(nearestCut(meta, 700).name).toBe("Medium");
    expect(nearestCut(meta, 700, { italic: true }).name).toBe("Bold");
  });
  it("reaches each cut by its exact font name", () => {
    const [meta] = groupFonts([{ family: "Meta Pro", style: "Cond Bold", postscriptName: "MetaPro-CondBold" }, { family: "Meta Pro", style: "Bold Italic", postscriptName: "MetaPro-BoldItalic" }]);
    expect(reach(meta, nearestCut(meta, 700, { width: 75 }))).toEqual({ css: "LTE Meta Pro Condensed", weight: 700 });
    expect(exactFaces(meta)).toEqual([
      { css: "LTE Meta Pro Condensed", src: 'local("MetaPro-CondBold")', weight: "700", style: "normal" },
      { css: "LTE Meta Pro", src: 'local("MetaPro-BoldItalic")', weight: "700", style: "italic" },
    ]);
  });
});

/** Smallest font file that has only fvar and name tables. */
function fakeFont(): ArrayBuffer {
  const names = ["Weight", "Grade", "Heavy"].map((s) => [...s].flatMap((c) => [0, c.charCodeAt(0)]));
  const u16 = (n: number) => [(n >> 8) & 255, n & 255];
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const fix = (n: number) => u32(Math.round(n * 65536) >>> 0);
  const tag = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const fvar = [...u16(1), ...u16(0), ...u16(16), ...u16(2), ...u16(2), ...u16(20), ...u16(1), ...u16(12),
    ...tag("wght"), ...fix(100), ...fix(400), ...fix(900), ...u16(0), ...u16(256),
    ...tag("GRAD"), ...fix(-200), ...fix(0), ...fix(150), ...u16(1), ...u16(257),
    ...u16(258), ...u16(0), ...fix(800), ...fix(-12.5)];
  let off = 0;
  const records = names.flatMap((n, i) => { const r = [...u16(3), ...u16(1), ...u16(0x409), ...u16(256 + i), ...u16(n.length), ...u16(off)]; off += n.length; return r; });
  const name = [...u16(0), ...u16(3), ...u16(6 + records.length), ...records, ...names.flat()];
  const start = 12 + 32;
  return new Uint8Array([...u32(0x00010000), ...u16(2), 0, 0, 0, 0, 0, 0,
    ...tag("fvar"), ...u32(0), ...u32(start), ...u32(fvar.length),
    ...tag("name"), ...u32(0), ...u32(start + fvar.length), ...u32(name.length), ...fvar, ...name]).buffer;
}

describe("reading variable font axes", () => {
  it("reads axes, hidden flags, and named styles", () => {
    expect(readVariations(fakeFont())).toEqual({
      axes: [
        { tag: "wght", name: "Weight", min: 100, def: 400, max: 900, hidden: false },
        { tag: "GRAD", name: "Grade", min: -200, def: 0, max: 150, hidden: true },
      ],
      instances: [{ name: "Heavy", at: { wght: 800, GRAD: -12.5 } }],
    });
  });
  it("returns nothing for damaged or static files", () => {
    expect(readVariations(new ArrayBuffer(3))).toBeNull();
    expect(readVariations(fakeFont().slice(0, 60))).toBeNull();
  });
});
