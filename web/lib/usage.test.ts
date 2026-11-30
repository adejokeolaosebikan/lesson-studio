import { describe, expect, it } from "vitest";
import { summarizeUsage, utcDayStart, utcMonthStart } from "./usage";

describe("day and month boundaries (UTC, like the daily limit)", () => {
  it("finds midnight UTC of the same day", () => {
    const t = Date.UTC(2026, 10, 30, 23, 59, 59);
    expect(utcDayStart(t)).toBe(Date.UTC(2026, 10, 30));
    expect(utcDayStart(Date.UTC(2026, 10, 30, 0, 0, 0))).toBe(Date.UTC(2026, 10, 30));
  });
  it("finds the first of the month", () => {
    expect(utcMonthStart(Date.UTC(2026, 11, 31, 12))).toBe(Date.UTC(2026, 11, 1));
  });
});

describe("summarizeUsage", () => {
  it("says how many are used, left, and the bar width", () => {
    expect(summarizeUsage(1, 3, 7)).toEqual({ today: 1, limit: 3, left: 2, pct: 33, label: "1 of 3 videos used today", thisMonth: 7 });
  });
  it("never goes past full or below zero", () => {
    const over = summarizeUsage(5, 3, 0);
    expect(over.left).toBe(0);
    expect(over.pct).toBe(100);
    expect(summarizeUsage(-2, 3, -1)).toMatchObject({ today: 0, thisMonth: 0 });
  });
  it("copes with a limit of one and with nonsense", () => {
    expect(summarizeUsage(0, 1, 0).label).toBe("0 of 1 video used today");
    expect(summarizeUsage(1, 0, 0).limit).toBe(1);
  });
});
