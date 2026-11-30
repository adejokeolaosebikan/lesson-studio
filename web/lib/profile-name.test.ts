import { describe, expect, it } from "vitest";
import { cleanName, MAX_NAME } from "./profile-name";

describe("cleanName", () => {
  it("trims and collapses spaces", () => {
    expect(cleanName("  Ada   Lovelace ")).toBe("Ada Lovelace");
    expect(cleanName("a\n\tb")).toBe("a b");
  });
  it("cuts long names", () => {
    expect(cleanName("x".repeat(200))).toHaveLength(MAX_NAME);
  });
  it("turns blank into empty, which means 'use my email'", () => {
    expect(cleanName("   ")).toBe("");
  });
});
