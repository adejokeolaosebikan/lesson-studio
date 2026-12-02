import { describe, expect, it } from "vitest";
import { dragCrop } from "./crop";

const box = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };

describe("dragCrop", () => {
  it("moves the box and stops at the picture's edges", () => {
    const m = dragCrop(box, "move", 0.1, -0.1);
    expect(m.x).toBeCloseTo(0.3);
    expect(m.y).toBeCloseTo(0.1);
    expect([m.w, m.h]).toEqual([0.4, 0.4]);
    expect(dragCrop(box, "move", 5, 5)).toEqual({ x: 0.6, y: 0.6, w: 0.4, h: 0.4 });
    expect(dragCrop(box, "move", -5, -5)).toEqual({ x: 0, y: 0, w: 0.4, h: 0.4 });
  });
  it("drags the left edge without moving the right edge", () => {
    const r = dragCrop(box, "w", 0.1, 0);
    expect(r.x).toBeCloseTo(0.3);
    expect(r.x + r.w).toBeCloseTo(0.6);
  });
  it("drags the bottom-right corner to make the box bigger, up to the picture's edge", () => {
    const a = dragCrop(box, "se", 0.1, 0.1);
    expect([a.w, a.h]).toEqual([0.5, 0.5]);
    const b = dragCrop(box, "se", 5, 5);
    expect(b.w).toBeCloseTo(0.8);
    expect(b.h).toBeCloseTo(0.8);
  });
  it("never makes the box smaller than the minimum, whichever way it is dragged", () => {
    const a = dragCrop(box, "e", -5, 0);
    expect(a.w).toBeCloseTo(0.05);
    const b = dragCrop(box, "w", 5, 0);
    expect(b.w).toBeCloseTo(0.05);
    expect(b.x + b.w).toBeCloseTo(0.6);
    expect(dragCrop(box, "n", 0, 5).h).toBeCloseTo(0.05);
  });
});
