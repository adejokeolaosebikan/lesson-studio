import { describe, expect, it } from "vitest";
import { imageExtra } from "./extras";
import { placeOnTarget } from "./placement";
import { addShotSpot, hasRoomForShot, normalizeShot, roomForShot, setShotSkipped, SHOT_SLOT, shotState, summarizeShots, type Shot } from "./shots";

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

describe("room for a screenshot", () => {
  const cardsSlide = { design: "steps", heading: "Upload", subtitle: "Follow these", cards: [{ title: "Open settings", body: "Go to the skills page." }, { body: "Click upload." }], note: "tip", shot };
  it("turns a card slide into a title and a short list, keeping the words", () => {
    const out = roomForShot(cardsSlide);
    expect(out.design).toBe("bullets");
    expect((out as { points?: string[] }).points).toEqual(["Open settings: Go to the skills page.", "Click upload."]);
    expect(out.heading).toBe("Upload");
    expect("cards" in out || "note" in out).toBe(false);
    expect(hasRoomForShot(out)).toBe(true);
  });
  it("leaves alone slides with no request, the opening slide, and slides already made roomy", () => {
    const plain = { ...cardsSlide, shot: undefined };
    expect(roomForShot(plain)).toBe(plain);
    const cover = { ...cardsSlide, design: "cover" };
    expect(roomForShot(cover)).toBe(cover);
    const done = roomForShot(cardsSlide);
    expect(roomForShot(done)).toBe(done);
  });
  it("puts the picture inside the reserved slot, in its own shape", () => {
    const pic = imageExtra("/api/slide-image/u/l/a.webp", 1600, 900, "x", [], () => 0, SHOT_SLOT);
    expect(pic.x).toBeGreaterThanOrEqual(SHOT_SLOT.x);
    expect(pic.x + pic.w).toBeLessThanOrEqual(SHOT_SLOT.x + SHOT_SLOT.w);
    expect(pic.y).toBeGreaterThanOrEqual(SHOT_SLOT.y);
    expect(pic.y + pic.h).toBeLessThanOrEqual(SHOT_SLOT.y + SHOT_SLOT.h);
    expect(Math.abs(pic.w / pic.h - 1600 / 900)).toBeLessThan(0.02);
  });
  it("keeps a zoomed picture inside the slot too", () => {
    const pic = imageExtra("/api/slide-image/u/l/a.webp", 1600, 900, "x", [], () => 0, SHOT_SLOT);
    const arrow = { id: "m-aaaa", type: "mark" as const, x: 0, y: 0, w: 90, h: 90, mark: "arrow" as const, turn: 0 };
    const area = { top: SHOT_SLOT.y, height: SHOT_SLOT.h, left: SHOT_SLOT.x, width: SHOT_SLOT.w };
    for (const zoom of [false, true]) {
      const out = placeOnTarget({ extras: [pic, arrow] }, pic.id, arrow.id, { x: 0.7, y: 0.65, w: 0.2, h: 0.1 }, 1600 / 900, zoom, area);
      const f = out.extras!.find((e) => e.id === pic.id)!;
      expect(f.x).toBeGreaterThanOrEqual(SHOT_SLOT.x - 1);
      expect(f.x + f.w).toBeLessThanOrEqual(SHOT_SLOT.x + SHOT_SLOT.w + 1);
      expect(f.y).toBeGreaterThanOrEqual(SHOT_SLOT.y - 1);
      expect(f.y + f.h).toBeLessThanOrEqual(SHOT_SLOT.y + SHOT_SLOT.h + 1);
    }
  });
});

describe("addShotSpot", () => {
  const plain = { design: "cards", heading: "Open settings", cards: [{ title: "One", body: "Go." }] };
  it("adds a request named after the slide, and makes room for the picture", () => {
    const out = addShotSpot(plain) as { design: string; shot?: { capture: string; point: string } };
    expect(out.shot?.capture).toBe("The screen for \u201cOpen settings\u201d");
    expect(out.design).toBe("bullets");
  });
  it("leaves the opening slide and slides that already have a request alone", () => {
    const cover = { ...plain, design: "cover" };
    expect(addShotSpot(cover)).toBe(cover);
    const asked = { ...plain, shot };
    expect(addShotSpot(asked)).toBe(asked);
  });
});
