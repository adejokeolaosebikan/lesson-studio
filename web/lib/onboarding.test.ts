import { describe, expect, it } from "vitest";
import { freeLine, STAGES, TOPIC_IDEAS } from "./onboarding";

describe("topic ideas", () => {
  it("have a short pill label and a full sentence for the box", () => {
    expect(TOPIC_IDEAS.length).toBeGreaterThanOrEqual(4);
    for (const t of TOPIC_IDEAS) {
      expect(t.label.length).toBeGreaterThan(2);
      expect(t.label.length).toBeLessThanOrEqual(16); // fits a pill
      expect(t.text.length).toBeGreaterThan(15);
      expect(t.text.length).toBeLessThan(2000); // the form's limit
      expect(t.text).toBe(t.text.trim());
    }
  });
  it("are distinct", () => {
    expect(new Set(TOPIC_IDEAS.map((t) => t.label)).size).toBe(TOPIC_IDEAS.length);
    expect(new Set(TOPIC_IDEAS.map((t) => t.text)).size).toBe(TOPIC_IDEAS.length);
  });
});

describe("stages", () => {
  it("are three, each with a short title and its own icon", () => {
    expect(STAGES).toHaveLength(3);
    for (const s of STAGES) expect(s.title.length).toBeLessThan(24);
    expect(new Set(STAGES.map((s) => s.icon)).size).toBe(3);
  });
});

describe("freeLine", () => {
  it("states the daily allowance with the right plural", () => {
    expect(freeLine(3)).toBe("You can create three free videos daily.");
    expect(freeLine(1)).toBe("You can create one free video daily.");
    expect(freeLine(12)).toBe("You can create 12 free videos daily.");
  });
});
