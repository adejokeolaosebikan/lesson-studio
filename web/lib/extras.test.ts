import { describe, expect, it } from "vitest";
import { extraKey, extraTypeOfKey, isExtraKey, MAX_EXTRAS, newExtra, normalizeExtras } from "./extras";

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
