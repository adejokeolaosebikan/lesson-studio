import { describe, expect, it } from "vitest";
import { sharingMessage as msg } from "@/lib/sharing-errors";

describe("sharingMessage", () => {
  it("explains each rule", () => {
    expect(msg({ message: "reason_required" })).toContain("reason");
    expect(msg({ message: "owner_only" })).toContain("owner");
    expect(msg({ message: "already_pending" })).toContain("already a request");
    expect(msg({ message: "cannot_invite_self" })).toContain("your own");
  });
  it("points at the migration when the function is missing", () => {
    expect(msg({ code: "PGRST202", message: "x" })).toContain("0013_lesson_members.sql");
  });
  it("never shows raw database text", () => {
    const out = msg({ code: "XX000", message: 'relation "x" does not exist' });
    expect(out).not.toContain("relation");
  });
});
