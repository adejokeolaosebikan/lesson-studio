import { afterEach, describe, expect, it, vi } from "vitest";
import { musicEnabled } from "./music";

afterEach(() => vi.unstubAllEnvs());

describe("the background music switch", () => {
  it("is off unless it is switched on", () => {
    vi.stubEnv("NEXT_PUBLIC_BACKGROUND_MUSIC", "");
    expect(musicEnabled()).toBe(false);
  });

  it("is on only for the value 1", () => {
    vi.stubEnv("NEXT_PUBLIC_BACKGROUND_MUSIC", "0");
    expect(musicEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_BACKGROUND_MUSIC", "1");
    expect(musicEnabled()).toBe(true);
  });
});
