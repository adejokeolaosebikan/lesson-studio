import { describe, expect, it } from "vitest";
import { refusal, renderingNote, roleAllows } from "@/lib/lesson-roles";

describe("roleAllows", () => {
  it("owner can do everything", () => {
    for (const need of ["view", "edit", "own"] as const) expect(roleAllows("owner", need)).toBe(true);
  });
  it("editor can view and edit but not own", () => {
    expect(roleAllows("editor", "view")).toBe(true);
    expect(roleAllows("editor", "edit")).toBe(true);
    expect(roleAllows("editor", "own")).toBe(false);
  });
  it("commenter can only view", () => {
    expect(roleAllows("commenter", "view")).toBe(true);
    expect(roleAllows("commenter", "edit")).toBe(false);
    expect(roleAllows("commenter", "own")).toBe(false);
  });
  it("no role gets nothing", () => {
    expect(roleAllows(null, "view")).toBe(false);
    expect(roleAllows(undefined, "view")).toBe(false);
  });
});

describe("refusal", () => {
  it("says the owner-only rule plainly", () => expect(refusal("editor", "own")).toContain("owner"));
  it("tells a commenter they can look only", () => expect(refusal("commenter", "edit")).toContain("look at"));
});

describe("renderingNote", () => {
  it("is empty when nothing is rendering", () => expect(renderingNote(null)).toBeNull());
  it("names the other person", () => expect(renderingNote({ name: "Edi", mine: false })).toContain("Edi is making a video"));
  it("says yours when it is yours", () => expect(renderingNote({ name: "Edi", mine: true })).toContain("Your video"));
});
