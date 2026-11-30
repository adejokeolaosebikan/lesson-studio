import { describe, expect, it } from "vitest";
import { authNotice } from "./auth-messages";

describe("authNotice", () => {
  it("gives the message for a known code", () => {
    expect(authNotice("oauth")).toMatch(/Google sign-in didn't finish/);
    expect(authNotice(["link", "x"])).toMatch(/expired/);
  });
  it("never prints anything it doesn't know", () => {
    expect(authNotice("<script>alert(1)</script>")).toBeNull();
    expect(authNotice("toString")).toBeNull();
    expect(authNotice("__proto__")).toBeNull();
    expect(authNotice(undefined)).toBeNull();
    expect(authNotice("")).toBeNull();
  });
});
