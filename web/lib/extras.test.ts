import { describe, expect, it } from "vitest";
import { cropExtra, extraKey, extraTypeOfKey, imageExtra, isExtraKey, MAX_EXTRAS, newExtra, normalizeCrop, normalizeExtras } from "./extras";

describe("newExtra", () => {
  it("makes an id that names its type and avoids ones in use", () => {
    const a = newExtra("text", [], () => 0);
    expect(a.id).toBe("t-0000");
    const b = newExtra("text", [a.id], (() => { let n = 0; return () => (n++ === 0 ? 0 : 0.5); })());
    expect(b.id).not.toBe(a.id);
    expect(newExtra("shape", [], () => 0.2).id.startsWith("s-")).toBe(true);
  });
  it("gives each kind a usable size", () => {
    expect(newExtra("text", []).text).toBe("New text");
    expect(newExtra("shape", [], Math.random, "ellipse").shape).toBe("ellipse");
    const t = newExtra("text", []);
    expect(t.x + t.w).toBeLessThanOrEqual(960);
  });
});

describe("keys", () => {
  it("round-trips", () => {
    const e = newExtra("shape", []);
    expect(isExtraKey(extraKey(e))).toBe(true);
    expect(extraTypeOfKey(extraKey(e))).toBe("shape");
    expect(extraTypeOfKey("heading")).toBeNull();
    expect(isExtraKey("x.zz-1234")).toBe(false);
  });
});

describe("normalizeExtras", () => {
  it("keeps good entries and clamps numbers", () => {
    const out = normalizeExtras([{ id: "t-ab12", type: "text", x: 5000, y: -9000, w: 1, h: 99999, text: "Hi" }]);
    expect(out).toEqual([{ id: "t-ab12", type: "text", x: 960, y: -200, w: 20, h: 540, text: "Hi" }]);
  });
  it("drops unknown types, bad ids and duplicates", () => {
    const out = normalizeExtras([
      { id: "t-ab12", type: "text", x: 1, y: 1, w: 50, h: 50 },
      { id: "t-ab12", type: "text", x: 2, y: 2, w: 50, h: 50 },
      { id: "bad id", type: "text" },
      { id: "q-ab12", type: "video" },
      null, "x",
    ]);
    expect(out).toHaveLength(1);
  });
  it("allows images only from https addresses", () => {
    expect(normalizeExtras([{ id: "i-ab12", type: "image", x: 1, y: 1, w: 50, h: 50, src: "javascript:alert(1)" }])).toBeUndefined();
    expect(normalizeExtras([{ id: "i-ab12", type: "image", x: 1, y: 1, w: 50, h: 50, src: "data:image/png;base64,AAAA" }])).toBeUndefined();
    expect(normalizeExtras([{ id: "i-ab12", type: "image", x: 1, y: 1, w: 50, h: 50, src: "https://example.com/a.png", alt: "A" }])?.[0].src).toBe("https://example.com/a.png");
  });
  it("caps the count and returns undefined when empty", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `t-${String(i).padStart(4, "0")}`, type: "text", x: 1, y: 1, w: 50, h: 50 }));
    expect(normalizeExtras(many)).toHaveLength(MAX_EXTRAS);
    expect(normalizeExtras([])).toBeUndefined();
    expect(normalizeExtras("nope")).toBeUndefined();
  });
  it("defaults an unknown shape to a rectangle", () => {
    expect(normalizeExtras([{ id: "s-ab12", type: "shape", x: 1, y: 1, w: 50, h: 50, shape: "star" }])?.[0].shape).toBe("rect");
  });
});

describe("marks and private pictures", () => {
  const U = "3f2b6c1e-0a4d-4b8e-9c5a-1d2e3f4a5b6c";
  const L = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
  it("makes arrows, rings and blurs with their own sizes", () => {
    expect(newExtra("mark", [], () => 0.1, "rect", "arrow")).toMatchObject({ mark: "arrow", turn: 0 });
    expect(newExtra("mark", [], () => 0.1, "rect", "ring").mark).toBe("ring");
    expect(newExtra("mark", [], () => 0.1, "rect", "blur").id.startsWith("m-")).toBe(true);
  });
  it("keeps marks, snaps an arrow's turn to 45 degrees and defaults a bad kind", () => {
    const [a] = normalizeExtras([{ id: "m-ab12", type: "mark", x: 1, y: 1, w: 50, h: 50, mark: "arrow", turn: 100 }])!;
    expect(a.mark).toBe("arrow");
    expect(a.turn).toBe(90);
    expect(normalizeExtras([{ id: "m-ab12", type: "mark", x: 1, y: 1, w: 50, h: 50, mark: "laser" }])![0].mark).toBe("arrow");
    expect(normalizeExtras([{ id: "m-cd34", type: "mark", x: 1, y: 1, w: 50, h: 50, mark: "blur", turn: 90 }])![0].turn).toBeUndefined();
  });
  it("accepts pictures from the app's own image address and nothing like it", () => {
    const ok = `/api/slide-image/${U}/${L}/abcd1234.webp`;
    expect(normalizeExtras([{ id: "i-ab12", type: "image", x: 1, y: 1, w: 50, h: 50, src: ok }])?.[0].src).toBe(ok);
    for (const bad of [`/api/slide-image/${U}/${L}/../x.webp`, `/api/slide-image/${U}/x.webp`, `//evil.com/a.png`, `/api/other/${U}/${L}/abcd1234.webp`, `/api/slide-image/${U}/${L}/abcd1234.svg`]) {
      expect(normalizeExtras([{ id: "i-ab12", type: "image", x: 1, y: 1, w: 50, h: 50, src: bad }])).toBeUndefined();
    }
  });
  it("knows a mark's key", () => {
    expect(isExtraKey("x.m-ab12")).toBe(true);
    expect(extraTypeOfKey("x.m-ab12")).toBe("mark");
  });
});

describe("imageExtra", () => {
  it("fits a wide screenshot inside the slide without stretching it, centred", () => {
    const e = imageExtra("https://x.test/a.png", 1600, 900, "Settings page", []);
    expect(e.w / e.h).toBeCloseTo(1600 / 900, 1);
    expect(e.w).toBeLessThanOrEqual(640);
    expect(e.h).toBeLessThanOrEqual(340);
    expect(e.x).toBe(Math.round((960 - e.w) / 2));
    expect(e.type).toBe("image");
  });
  it("copes with a tall picture and a missing size", () => {
    expect(imageExtra("https://x.test/a.png", 400, 1200, "", []).h).toBeLessThanOrEqual(340);
    expect(imageExtra("https://x.test/a.png", 0, 0, "", []).w).toBeGreaterThan(0);
  });
});

describe("cropping a picture", () => {
  const pic = { id: "i-ab12", type: "image" as const, x: 100, y: 50, w: 600, h: 300, src: "https://x.test/a.png", alt: "" }; // a 2:1 picture
  it("keeps a crop inside the picture and never too small", () => {
    expect(normalizeCrop({ x: -1, y: 0.2, w: 5, h: 0.001 })).toEqual({ x: 0, y: 0.2, w: 1, h: 0.05 });
    expect(normalizeCrop({ x: 0, y: 0, w: 1, h: 1 })).toBeUndefined();
    expect(normalizeCrop({ x: "a" })).toBeUndefined();
    expect(normalizeCrop(null)).toBeUndefined();
  });
  it("reshapes the element to the cropped part without squashing it", () => {
    const c = cropExtra(pic, { x: 0, y: 0, w: 0.5, h: 1 }); // left half of a 2:1 picture is 1:1
    expect(c.w / c.h).toBeCloseTo(1, 1); // square, not squashed
    expect(c.h).toBeLessThanOrEqual(420); // a square 600 wide would be too tall for the slide, so it is scaled down to fit
    const wide = cropExtra(pic, { x: 0, y: 0, w: 1, h: 0.5 }); // the top half of a 2:1 picture is 4:1
    expect(wide.w).toBe(600);
    expect(wide.h).toBe(150);
    expect(c.crop).toEqual({ x: 0, y: 0, w: 0.5, h: 1 });
  });
  it("cropping again starts from the whole picture, and removing the crop restores its shape", () => {
    const once = cropExtra(pic, { x: 0, y: 0, w: 0.5, h: 0.5 });
    const twice = cropExtra(once, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    expect(twice.w / twice.h).toBeCloseTo(2, 1);
    const back = cropExtra(twice, undefined);
    expect(back.w / back.h).toBeCloseTo(2, 1);
    expect(back.crop).toBeUndefined();
  });
  it("keeps a crop through saving and reloading", () => {
    const [e] = normalizeExtras([{ ...pic, crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } }])!;
    expect(e.crop).toEqual({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
  });
});
