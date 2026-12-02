import { describe, expect, it } from "vitest";
import { fitSize } from "./image-shrink";

describe("fitSize", () => {
  it("shrinks a large screenshot so the longest side is 1920", () => {
    expect(fitSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(fitSize(1000, 4000)).toEqual({ width: 480, height: 1920 });
  });
  it("never enlarges a small picture", () => {
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it("copes with a zero size", () => {
    expect(fitSize(0, 0).width).toBeGreaterThan(0);
  });
});
