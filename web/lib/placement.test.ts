import { describe, expect, it } from "vitest";
import { imageExtra, newExtra, type Extra } from "./extras";
import { arrowFor, parseTarget, placeOnTarget, pointOnSlide, suggestCrop } from "./placement";

describe("parseTarget", () => {
  it("turns [top, left, bottom, right] out of 1000 into a box of fractions", () => {
    expect(parseTarget({ found: true, box: [200, 100, 300, 400] })).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 });
    expect(parseTarget({ box_2d: [200, 100, 300, 400] })).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 });
  });
  it("accepts the answer wrapped in a one-item list", () => {
    expect(parseTarget([{ found: true, box: [200, 100, 300, 400] }])).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 });
    expect(parseTarget([200, 100, 300, 400])).toBeNull(); // a bare list of numbers is not an answer
  });
  it("says nothing when the AI didn't find it or the answer is unusable", () => {
    expect(parseTarget({ found: false })).toBeNull();
    expect(parseTarget({ found: false, box: [0, 0, 500, 500] })).toBeNull();
    expect(parseTarget(null)).toBeNull();
    expect(parseTarget({ box: [1, 2, 3] })).toBeNull();
    expect(parseTarget({ box: ["a", 0, 1, 1] })).toBeNull();
    expect(parseTarget({ box: [300, 300, 200, 200] })).toBeNull(); // corners the wrong way round
    expect(parseTarget({ box: [500, 500, 503, 503] })).toBeNull(); // a speck
  });
  it("won't point at the whole picture, and keeps numbers inside it", () => {
    expect(parseTarget({ box: [0, 0, 1000, 1000] })).toBeNull();
    expect(parseTarget({ box: [-50, 900, 400, 1500] })).toEqual({ x: 0.9, y: 0, w: 0.1, h: 0.4 });
  });
});

describe("suggestCrop", () => {
  const aspect = 16 / 9;
  it("zooms to about three times the thing, centred on it, and keeps it inside", () => {
    const c = suggestCrop({ x: 0.4, y: 0.4, w: 0.1, h: 0.1 }, aspect)!;
    expect(c.w).toBeCloseTo(0.3);
    expect(c.x).toBeLessThanOrEqual(0.4);
    expect(c.x + c.w).toBeGreaterThanOrEqual(0.5);
    expect(c.y).toBeLessThanOrEqual(0.4);
    expect(c.y + c.h).toBeGreaterThanOrEqual(0.5);
  });
  it("never zooms tighter than a third of the picture, however small the thing is", () => {
    const c = suggestCrop({ x: 0.5, y: 0.5, w: 0.02, h: 0.02 }, aspect)!;
    expect(c.w).toBeGreaterThanOrEqual(0.3 - 0.001);
    expect(c.h).toBeGreaterThanOrEqual(0.3 - 0.001);
  });
  it("stays inside the picture when the thing is in a corner", () => {
    const c = suggestCrop({ x: 0.9, y: 0.9, w: 0.08, h: 0.08 }, aspect)!;
    expect(c.x + c.w).toBeLessThanOrEqual(1.0001);
    expect(c.y + c.h).toBeLessThanOrEqual(1.0001);
    expect(c.x).toBeLessThanOrEqual(0.9);
    expect(c.y).toBeLessThanOrEqual(0.9);
  });
  it("keeps a sensible shape for a long thin thing", () => {
    const c = suggestCrop({ x: 0.1, y: 0.45, w: 0.8, h: 0.04 }, aspect);
    if (c) expect((c.w * aspect) / c.h).toBeLessThanOrEqual(2.41);
  });
  it("suggests nothing when zooming would barely help", () => {
    expect(suggestCrop({ x: 0.1, y: 0.1, w: 0.6, h: 0.6 }, aspect)).toBeNull();
    expect(suggestCrop({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, 0)).toBeNull();
  });
});

describe("pointOnSlide", () => {
  const frame = { x: 100, y: 50, w: 400, h: 200 };
  it("maps a spot in the whole picture onto its frame", () => {
    expect(pointOnSlide({ x: 0.5, y: 0.5 }, frame)).toEqual({ x: 300, y: 150 });
  });
  it("maps through a crop", () => {
    // Show the right half only: its middle is the picture's 0.75
    expect(pointOnSlide({ x: 0.75, y: 0.5 }, frame, { x: 0.5, y: 0, w: 0.5, h: 1 })).toEqual({ x: 300, y: 150 });
  });
});

describe("arrowFor", () => {
  // The tip is at 8% of the box, so with no turn the box starts just up-left of the tip.
  it("puts the tip on the spot, with the arrow trailing down-right when there is room", () => {
    const a = arrowFor({ x: 300, y: 200 });
    expect(a.turn).toBe(0);
    expect(a.x).toBeCloseTo(300 - 0.08 * 90, 0);
    expect(a.y).toBeCloseTo(200 - 0.08 * 90, 0);
  });
  it("turns the arrow when the spot is near the bottom-right so it doesn't run off the slide", () => {
    const a = arrowFor({ x: 940, y: 520 });
    expect(a.turn).not.toBe(0);
    // Wherever it turned, the whole box stays (nearly) inside the slide.
    expect(a.x).toBeGreaterThan(-60);
    expect(a.x + a.w).toBeLessThan(1020);
    expect(a.y + a.h).toBeLessThan(600);
  });
});

describe("placeOnTarget", () => {
  const picture = imageExtra("/api/slide-image/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/abcd1234.webp", 1920, 1080, "shot", [], () => 0.1);
  const arrow = newExtra("mark", [picture.id], () => 0.5, "rect", "arrow");
  const slide = { extras: [picture, arrow] as Extra[] };
  const target = { x: 0.4, y: 0.4, w: 0.1, h: 0.1 };

  it("zooms the picture and puts the arrow's tip on the thing", () => {
    const out = placeOnTarget(slide, picture.id, arrow.id, target, 1920 / 1080, true);
    const p = out.extras.find((e) => e.id === picture.id)!;
    const a = out.extras.find((e) => e.id === arrow.id)!;
    expect(p.crop).toBeDefined();
    const c = p.crop!;
    const tip = { x: a.x + 0.08 * a.w, y: a.y + 0.08 * a.h }; // turn is 0 here: the middle of the slide has room
    const want = pointOnSlide({ x: 0.45, y: 0.48 }, p, c);
    expect(a.turn).toBe(0);
    expect(tip.x).toBeCloseTo(want.x, 0);
    expect(tip.y).toBeCloseTo(want.y, 0);
    // the picture is still centred and keeps its shape
    expect(p.x + p.w / 2).toBeCloseTo(480, 0);
  });
  it("can show the whole picture instead, with the arrow still on the thing", () => {
    const zoomed = placeOnTarget(slide, picture.id, arrow.id, target, 1920 / 1080, true);
    const whole = placeOnTarget(zoomed, picture.id, arrow.id, target, 1920 / 1080, false);
    const p = whole.extras.find((e) => e.id === picture.id)!;
    const a = whole.extras.find((e) => e.id === arrow.id)!;
    expect(p.crop).toBeUndefined();
    const tip = { x: a.x + 0.08 * a.w, y: a.y + 0.08 * a.h };
    const want = pointOnSlide({ x: 0.45, y: 0.48 }, p);
    expect(tip.x).toBeCloseTo(want.x, 0);
    expect(tip.y).toBeCloseTo(want.y, 0);
  });
  it("leaves the slide alone if the picture or arrow has gone", () => {
    expect(placeOnTarget({ extras: [picture] }, picture.id, arrow.id, target, 1.7, true)).toEqual({ extras: [picture] });
    expect(placeOnTarget({ extras: [arrow] }, picture.id, arrow.id, target, 1.7, true)).toEqual({ extras: [arrow] });
    expect(placeOnTarget({}, picture.id, arrow.id, target, 1.7, true)).toEqual({});
  });
});
