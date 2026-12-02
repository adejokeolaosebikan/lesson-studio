import { describe, expect, it } from "vitest";
import { normalizeAngle, pointerAngle, rotationFor } from "./rotate";

describe("normalizeAngle", () => {
  it("keeps an angle between 0 and 360", () => {
    expect(normalizeAngle(-90)).toBe(270);
    expect(normalizeAngle(450)).toBe(90);
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(359.96)).toBe(0);
  });
  it("copes with a bad number", () => {
    expect(normalizeAngle(NaN)).toBe(0);
  });
});

describe("pointerAngle", () => {
  it("is 0 straight up, 90 to the right, 180 down, 270 to the left", () => {
    expect(pointerAngle(100, 100, 100, 50)).toBe(0);
    expect(pointerAngle(100, 100, 150, 100)).toBe(90);
    expect(pointerAngle(100, 100, 100, 150)).toBe(180);
    expect(pointerAngle(100, 100, 50, 100)).toBe(270);
  });
});

describe("rotationFor", () => {
  it("turns an arrow drawn pointing up-left so its tip faces the pointer", () => {
    expect(rotationFor(100, 100, 50, 50, -45)).toBe(0); // the pointer is already up-left: no turn
    expect(rotationFor(100, 100, 150, 50, -45)).toBe(90); // up-right: a quarter turn
    expect(rotationFor(100, 100, 100, 150, -45)).toBe(225); // straight down
  });
  it("snaps to 15 degrees when asked", () => {
    expect(rotationFor(0, 0, 100, -30, 0, true)).toBe(75); // 73.3 rounded to the nearest 15
    expect(rotationFor(0, 0, 100, -30, 0, false)).toBeCloseTo(73.3, 1);
  });
});
