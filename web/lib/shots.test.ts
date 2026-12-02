import { describe, expect, it } from "vitest";
import { normalizeShot, setShotSkipped, shotState, summarizeShots, type Shot } from "./shots";

const shot = { capture: "Settings with Skills open", point: "the Upload button" };

describe("normalizeShot", () => {
  it("keeps a clean request and tidies whitespace", () => {
    expect(normalizeShot({ capture: "  The  settings\npage ", point: "Upload" })).toEqual({ capture: "The settings page", point: "Upload" });
  });
  it("needs something to capture; point is optional", () => {
    expect(normalizeShot({ capture: "", point: "x" })).toBeUndefined();
    expect(normalizeShot("text")).toBeUndefined();
    expect(normalizeShot(null)).toBeUndefined();
    expect(normalizeShot({ capture: "A page" })).toEqual({ capture: "A page", point: "" });
  });
  it("limits how long it can be", () => {
    expect(normalizeShot({ capture: "a".repeat(500), point: "b".repeat(500) })).toMatchObject({ capture: "a".repeat(200), point: "b".repeat(120) });
  });
});

describe("shotState and summarizeShots", () => {
  it("is done once the slide has a picture, and skipped only while it has none", () => {
    expect(shotState({})).toBe("none");
    expect(shotState({ shot })).toBe("needed");
    expect(shotState({ shot: { ...shot, skipped: true } })).toBe("skipped");
    expect(shotState({ shot, extras: [{ type: "text" }] })).toBe("needed");
    expect(shotState({ shot, extras: [{ type: "image" }] })).toBe("done");
    expect(shotState({ shot: { ...shot, skipped: true }, extras: [{ type: "image" }] })).toBe("done");
  });
  it("counts what is done and lists what is missing, by slide", () => {
    const s = summarizeShots([{}, { shot, extras: [{ type: "image" }] }, { shot }, { shot: { ...shot, skipped: true } }]);
    expect(s).toMatchObject({ total: 2, done: 1, needed: 1 });
    expect(s.missing[0]).toMatchObject({ index: 2, capture: shot.capture });
  });
});

describe("setShotSkipped", () => {
  it("skips and un-skips, and ignores slides without a request", () => {
    const a = setShotSkipped<{ shot?: Shot }>({ shot }, true);
    expect(a.shot?.skipped).toBe(true);
    expect(setShotSkipped(a, false).shot).toEqual(shot);
    const none = {};
    expect(setShotSkipped(none, true)).toBe(none);
  });
});

describe("a slide keeps its request", () => {
  it("through normalizeSection, so saving and reloading never loses it", async () => {
    const { normalizeSection } = await import("@/lib/ai/prompts");
    const s = normalizeSection({ design: "bullets", heading: "Upload it", points: ["a"], narration: "n", shot: { capture: "Settings", point: "Upload", skipped: true } });
    expect(s.shot).toEqual({ capture: "Settings", point: "Upload", skipped: true });
    expect(normalizeSection({ design: "bullets", heading: "x", points: [], narration: "", shot: { capture: "" } }).shot).toBeUndefined();
  });
});
