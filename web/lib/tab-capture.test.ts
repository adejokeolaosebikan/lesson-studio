import { describe, expect, it } from "vitest";
import { shareProblem } from "./tab-capture";

const named = (name: string) => Object.assign(new Error("x"), { name });

describe("shareProblem", () => {
  it("says nothing when the person just closed the picker", () => {
    expect(shareProblem(named("NotAllowedError"))).toBe("");
    expect(shareProblem(named("AbortError"))).toBe("");
  });
  it("explains the common failures in plain words", () => {
    expect(shareProblem(named("NotFoundError"))).toMatch(/another tab/);
    expect(shareProblem(named("NotSupportedError"))).toMatch(/Ctrl\+V/);
    expect(shareProblem(new Error("no-frame"))).toMatch(/hasn't shown anything/);
  });
  it("never leaks a raw error message", () => {
    const text = shareProblem(new Error("getDisplayMedia exploded at line 42"));
    expect(text).not.toMatch(/exploded|line 42/);
    expect(text.length).toBeGreaterThan(10);
  });
});
