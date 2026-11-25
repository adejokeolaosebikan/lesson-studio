import { describe, expect, it } from "vitest";
import { formatSummary, summarize, type EvalRow } from "@/lib/ai/eval-metrics";

const row = (over: Partial<EvalRow> = {}): EvalRow => ({
  topic: "t", durationSec: 90, ideasOk: true, planOk: true, calls: 2, seconds: 10, repaired: false,
  firstProblems: 0, finalProblems: 0, wordsOffPct: 5, placeholders: 0, designs: 3, ...over,
});

describe("summarize", () => {
  it("passes a provider that gets everything right", () => {
    const s = summarize(Array.from({ length: 10 }, () => row()));
    expect(s).toMatchObject({ n: 10, planOk: 100, finalClean: 100, firstTryClean: 100, repairRate: 0, verdict: "PASS", avgCalls: 2 });
  });

  it("separates first-try quality from quality after repair", () => {
    const rows = [row(), row(), row({ firstProblems: 3, repaired: true }), row({ firstProblems: 2, repaired: true, finalProblems: 1 })];
    const s = summarize(rows);
    expect(s.firstTryClean).toBe(50);
    expect(s.finalClean).toBe(75);
    expect(s.repairRate).toBe(50);
  });

  it("calls it marginal when most outlines are usable but not all", () => {
    const rows = [...Array.from({ length: 8 }, () => row()), row({ finalProblems: 2 }), row({ finalProblems: 1 })];
    expect(summarize(rows).verdict).toBe("MARGINAL"); // 80% clean after repair
  });

  it("fails on errors and counts them", () => {
    const rows = [row(), row({ planOk: false, error: "AI limit reached", firstProblems: 0, finalProblems: 0 }), row({ planOk: false, error: "bad json" })];
    const s = summarize(rows);
    expect(s.planOk).toBe(33);
    expect(s.verdict).toBe("FAIL");
    expect(s.errors).toEqual(["t: AI limit reached", "t: bad json"]);
  });

  it("never passes a provider that leaves stand-in text or misses the length", () => {
    expect(summarize(Array.from({ length: 5 }, () => row({ placeholders: 1 }))).verdict).not.toBe("PASS");
    expect(summarize(Array.from({ length: 5 }, () => row({ wordsOffPct: 40 }))).verdict).not.toBe("PASS");
  });

  it("handles no rows", () => {
    expect(summarize([])).toMatchObject({ n: 0, planOk: 0, verdict: "FAIL" });
  });
});

describe("formatSummary", () => {
  it("prints the figures a person needs", () => {
    const text = formatSummary("groq", summarize([row(), row({ firstProblems: 2, repaired: true })]));
    expect(text).toContain("Provider: groq");
    expect(text).toContain("Verdict:                  PASS");
    expect(text).toContain("Right on the first try:   50%");
    expect(text).toContain("Right after repair:       100%");
  });
});
