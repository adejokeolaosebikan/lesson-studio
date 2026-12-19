import { describe, expect, it } from "vitest";
import { STEPS } from "@/lib/data";
import { nextAction } from "./next-action";

describe("nextAction", () => {
  it("has a short label and a hint for every step", () => {
    for (const s of STEPS) {
      const a = nextAction(s.key);
      expect(a.label.length).toBeGreaterThan(3);
      expect(a.label.length).toBeLessThan(24);
      expect(a.hint.length).toBeGreaterThan(10);
      expect(a.hint.length).toBeLessThan(100);
    }
  });

  it("follows what has happened on the idea and outline steps", () => {
    expect(nextAction("idea", { hasProposals: false }).label).toBe("Get ideas");
    expect(nextAction("idea").label).toBe("Pick an idea");
    expect(nextAction("outline", { hasPlan: false }).label).toBe("Set the length");
    expect(nextAction("outline").label).toBe("Check the script");
  });

  it("asks for an approval when a published lesson has none", () => {
    expect(nextAction("published", { approved: false }).label).toBe("Choose a video");
    expect(nextAction("published").label).toBe("Download it");
  });

  it("says what comes next, in plain words", () => {
    expect(nextAction("slides").hint).toMatch(/pick a voice/i);
    expect(nextAction("video").hint).toMatch(/Review step/);
  });

  it("avoids filler", () => {
    for (const s of STEPS) {
      const text = `${nextAction(s.key).label} ${nextAction(s.key).hint}`;
      expect(text).not.toMatch(/nothing is running|simply|just |successfully|please/i);
    }
  });
});
