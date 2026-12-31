import { describe, expect, it } from "vitest";
import { MAIN, merge, nameProblem, sameContent, type Profiles } from "../src/profiles";
import { fileProfiles, repair, toFile } from "../src/settings";
import { Store } from "../src/store";
import { settings, theme } from "./helpers";

const h1 = (s: number) => ({ h1: { s } });
const three = (): Profiles => ({ main: { name: "Main", elements: h1(1) }, pa: { name: "Mobile", elements: h1(2) }, pb: { name: "Tablet", elements: h1(3) } });
const roundTrip = (raw: unknown) => JSON.parse(JSON.stringify(toFile(repair(raw)))) as Record<string, unknown>;

describe("saved profiles", () => {
  it("turns settings from before profiles into the first profile", () => {
    const s = repair({ version: 1, elements: { h1: { f: "Meta Pro", w: 700 } } });
    expect(s.profiles).toEqual({ main: { name: "Main", elements: { h1: { f: "Meta Pro", w: 700 } } } });
    expect(s.elements).toEqual(s.profiles.main.elements);
  });
  it("keeps the first profile where older versions look for it, and gives the others keys of their own", () => {
    const file = roundTrip({ elements: h1(1), mainName: "Desktop", "profile:pa": { name: "Mobile", elements: h1(2) } });
    expect(file).toMatchObject({ elements: h1(1), mainName: "Desktop", "profile:pa": { name: "Mobile", elements: h1(2) } });
    expect(file).not.toHaveProperty("profiles");
    expect(roundTrip(file)).toEqual(file);
  });
  it("skips damaged profiles and repairs the rest", () => {
    const s = repair({ elements: {}, "profile:pa": 7, "profile:__proto__": { elements: {} }, "profile:pb": { elements: { h1: { s: "big", w: 500 }, nope: {} } } });
    expect(Object.keys(s.profiles)).toEqual(["main", "pb"]);
    expect(s.profiles.pb).toEqual({ name: "Profile", elements: { h1: { w: 500 } } });
  });
});

describe("two devices saving the same file", () => {
  it("keeps the other device's edit to another profile", () => {
    const base = three(), mine = three(), file = three();
    mine.main.elements = h1(9); file.pa.elements = h1(8);
    expect(merge(mine, file, base)).toEqual({ ...three(), main: { name: "Main", elements: h1(9) }, pa: { name: "Mobile", elements: h1(8) } });
  });
  it("lets this device's edit win in the same profile", () => {
    const mine = three(), file = three();
    mine.pa.elements = h1(9); file.pa.elements = h1(8);
    expect(merge(mine, file, three()).pa.elements).toEqual(h1(9));
  });
  it("removes what was deleted on either device, and keeps what was added on either", () => {
    const mine = three(), file = three();
    delete mine.pa; delete file.pb;
    mine.pc = { name: "Mine", elements: {} }; file.pd = { name: "Theirs", elements: {} };
    expect(Object.keys(merge(mine, file, three())).sort()).toEqual(["main", "pc", "pd"]);
  });
  it("keeps a profile edited here even if it was deleted elsewhere", () => {
    const mine = three(), file = three();
    mine.pb.elements = h1(9); delete file.pb;
    expect(merge(mine, file, three()).pb.elements).toEqual(h1(9));
  });
  it("doesn't take a file from an older version as a request to delete", () => {
    const old = { version: 1, elements: h1(5) };
    expect(fileProfiles(old, three())).toEqual({ ...three(), main: { name: "Main", elements: h1(5) } });
  });
  it("changes nothing when the file is missing or unreadable", () => {
    for (const raw of [null, undefined, "", []]) expect(fileProfiles(raw, three())).toEqual(three());
  });
  it("ignores key order", () => {
    expect(sameContent({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameContent({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(sameContent([1, 2], [2, 1])).toBe(false);
  });
});

describe("using profiles", () => {
  const make = (profile = MAIN) => new Store({ ...settings(h1(1)), profiles: three() }, theme(), profile);
  it("starts on this device's profile, or the first one if it's gone", () => {
    expect(make("pa").data.elements).toEqual(h1(2));
    expect(make("gone").profile).toBe(MAIN);
  });
  it("edits only the profile in use", () => {
    const s = make("pa");
    s.select("h1"); s.patch("", { w: 700 });
    expect(s.snapshot().profiles).toEqual({ ...three(), pa: { name: "Mobile", elements: { h1: { s: 2, w: 700 } } } });
    s.useProfile(MAIN);
    expect(s.data.elements).toEqual(h1(1));
    expect(s.canUndo).toBe(false);
    s.useProfile("pa");
    expect(s.data.elements.h1.w).toBe(700);
  });
  it("drops an unconfirmed preview when switching", () => {
    const s = make();
    s.openWheel(true); s.suggest(); s.useProfile("pa");
    expect(s.previewing).toBe(false);
    expect(s.snapshot().profiles).toEqual(three());
  });
  it("adds a copy that doesn't share edits, or a blank profile", () => {
    const s = make(), told: string[] = [];
    s.onProfile = (id) => told.push(id);
    s.addProfile("Phone", MAIN);
    const id = s.profile;
    s.select("h1"); s.patch("", { s: 4 });
    expect(s.snapshot().profiles.main.elements).toEqual(h1(1));
    s.addProfile("Blank");
    expect(s.data.elements).toEqual({});
    s.useProfile(id); s.deleteProfile();
    expect(s.profile).toBe(MAIN);
    expect(s.snapshot().profiles).not.toHaveProperty(id);
    expect(told).toHaveLength(4);
    s.deleteProfile();
    expect(s.profile).toBe(MAIN);
    s.renameProfile("Desktop");
    expect(s.profileName).toBe("Desktop");
  });
  it("asks for a name no other profile has", () => {
    expect(nameProblem(" ", three())).toBeTruthy();
    expect(nameProblem("mobile ", three())).toBeTruthy();
    expect(nameProblem("mobile", three(), "pa")).toBe("");
    expect(nameProblem("Phone", three())).toBe("");
  });
  it("keeps this device's profile, and undo, when another device's edit arrives", () => {
    const s = make("pa");
    s.select("h1"); s.patch("", { w: 700 });
    const next = s.snapshot().profiles;
    next.main.elements = h1(7);
    s.adopt(next);
    expect([s.profile, s.canUndo, s.snapshot().profiles.main.elements]).toEqual(["pa", true, h1(7)]);
    delete next.pa;
    s.adopt({ ...next });
    expect([s.profile, s.canUndo]).toEqual([MAIN, false]);
    expect(s.data.elements).toEqual(h1(7));
  });
});
