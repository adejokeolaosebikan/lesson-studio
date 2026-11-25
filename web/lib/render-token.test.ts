import { describe, expect, it } from "vitest";
import { isValidRenderToken } from "@/lib/render-token";

const TOKEN = "a-long-enough-secret-123";

describe("isValidRenderToken", () => {
  it("accepts only the exact token", () => {
    expect(isValidRenderToken(TOKEN, TOKEN)).toBe(true);
    expect(isValidRenderToken(TOKEN + "x", TOKEN)).toBe(false);
    expect(isValidRenderToken(TOKEN.slice(0, -1), TOKEN)).toBe(false);
    expect(isValidRenderToken("A-long-enough-secret-123", TOKEN)).toBe(false);
  });

  it("is off when no token is configured, or it is too short to be a real secret", () => {
    expect(isValidRenderToken("anything", undefined)).toBe(false);
    expect(isValidRenderToken("", "")).toBe(false);
    expect(isValidRenderToken("short", "short")).toBe(false);
  });

  it("refuses a missing or empty token from the caller", () => {
    expect(isValidRenderToken(undefined, TOKEN)).toBe(false);
    expect(isValidRenderToken(null, TOKEN)).toBe(false);
    expect(isValidRenderToken("", TOKEN)).toBe(false);
  });
});
