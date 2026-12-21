import { describe, expect, it } from "vitest";
import { creditNote, utcDayStart } from "@/lib/render-credit";

describe("utcDayStart", () => {
  it("is midnight UTC of the same UTC day", () => {
    expect(utcDayStart(new Date("2026-12-21T23:59:59Z"))).toBe("2026-12-21T00:00:00.000Z");
    expect(utcDayStart(new Date("2026-12-22T00:00:01Z"))).toBe("2026-12-22T00:00:00.000Z");
  });
});

describe("creditNote", () => {
  it("tells an editor the video uses their own limit, not the owner's", () => {
    expect(creditNote(1, 3, false)).toBe("This uses your own daily video limit, not the owner's: 2 of 3 left today.");
  });
  it("tells the owner how many are left", () => expect(creditNote(0, 3, true)).toBe("This uses your daily video limit: 3 of 3 left today."));
  it("says when none are left", () => expect(creditNote(3, 3, false)).toContain("used all 3"));
  it("never shows a negative number", () => expect(creditNote(5, 3, true)).toContain("used all 3"));
});
