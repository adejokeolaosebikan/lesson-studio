import { describe, expect, it } from "vitest";
import { moveStep, stepsFor, TOUR_STEPS } from "./tour";

describe("tour", () => {
  it("keeps every step short", () => {
    for (const s of TOUR_STEPS) {
      expect(s.title.length).toBeLessThan(16);
      expect(s.text.length).toBeLessThan(110);
    }
  });

  it("skips steps whose target is not on the page", () => {
    const steps = stepsFor((t) => t !== "start");
    expect(steps[0].target).toBe("nav-home");
    expect(steps).toHaveLength(TOUR_STEPS.length - 1);
  });

  it("moves forward and back, and ends after the last step", () => {
    expect(moveStep(0, 1, 3)).toBe(1);
    expect(moveStep(2, 1, 3)).toBeNull();
    expect(moveStep(0, -1, 3)).toBe(0);
    expect(moveStep(2, -1, 3)).toBe(1);
  });
});
