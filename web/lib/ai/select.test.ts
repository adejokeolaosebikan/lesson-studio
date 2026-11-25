import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getProvider } from "@/lib/ai/provider";

const KEYS = ["AI_PROVIDER", "AI_BASE_URL", "AI_API_KEY", "AI_MODEL", "ANTHROPIC_API_KEY"] as const;
let saved: Record<string, string | undefined>;
beforeEach(() => { saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])); KEYS.forEach((k) => delete process.env[k]); });
afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

describe("getProvider presets", () => {
  it("groq needs only a key: the URL and model are preset", () => {
    process.env.AI_PROVIDER = "groq";
    expect(() => getProvider()).toThrow(/AI_API_KEY/);
    process.env.AI_API_KEY = "gsk-test";
    const p = getProvider();
    expect(p.name).toBe("groq");
  });

  it("gemini and openrouter also need a model name, because none is preset", () => {
    process.env.AI_API_KEY = "k";
    for (const which of ["gemini", "openrouter"]) {
      process.env.AI_PROVIDER = which;
      expect(() => getProvider()).toThrow(/AI_MODEL/);
      process.env.AI_MODEL = "some-model";
      expect(getProvider().name).toBe(which);
      delete process.env.AI_MODEL;
    }
  });

  it("ollama needs no key but does need a model", () => {
    process.env.AI_PROVIDER = "ollama";
    expect(() => getProvider()).toThrow(/AI_MODEL/);
    process.env.AI_MODEL = "llama3.1";
    expect(getProvider().name).toBe("ollama");
  });

  it("the generic provider needs a URL, a model and a key", () => {
    process.env.AI_PROVIDER = "openai-compatible";
    expect(() => getProvider()).toThrow(/AI_BASE_URL/);
    process.env.AI_BASE_URL = "https://example.com/v1";
    expect(() => getProvider()).toThrow(/AI_MODEL/);
    process.env.AI_MODEL = "m";
    expect(() => getProvider()).toThrow(/AI_API_KEY/);
    process.env.AI_API_KEY = "k";
    expect(getProvider().name).toBe("openai-compatible");
  });

  it("ignores stray spaces and newlines around pasted settings", () => {
    process.env.AI_PROVIDER = " groq\n";
    process.env.AI_API_KEY = "  gsk-test \r\n";
    expect(getProvider().name).toBe("groq");
    process.env.AI_API_KEY = "   ";
    expect(() => getProvider()).toThrow(/AI_API_KEY/); // a blank key counts as missing
    process.env.AI_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "  ";
    expect(() => getProvider()).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("lists the known names when given an unknown one", () => {
    process.env.AI_PROVIDER = "nope";
    expect(() => getProvider()).toThrow(/mock, anthropic, groq, gemini, openrouter, ollama/);
  });
});
