import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { DEFAULTS, withDefaultVoice } from "./timing";
import { isKnownVoice, storedVoice, VOICES, voiceName } from "./voices";

it("offers only the locally packaged voices and a matching sample for each", () => {
  const config = readFileSync(path.join(__dirname, "../../worker/render/config.py"), "utf8");
  expect(config).toContain(`DEFAULT_VOICE = "${DEFAULTS.voice}"`);
  expect(DEFAULTS.voice).toBe(VOICES[0].id);
  expect(voiceName(DEFAULTS.voice)).toBe("Heart");
  for (const voice of VOICES) {
    expect(voice.id).toMatch(/^kokoro:/);
    expect(isKnownVoice(voice.id)).toBe(true);
    const preset = voice.id.slice(7);
    expect(config).toContain(`"${preset}"`);
    expect(readFileSync(path.join(__dirname, "../public/voices", preset + ".mp3")).length).toBeGreaterThan(0);
  }
});

it("upgrades stored preferences while rejecting unsupported new selections", () => {
  expect(storedVoice("retired")).toBe(DEFAULTS.voice);
  expect(isKnownVoice("retired")).toBe(false);
  expect(isKnownVoice("kokoro:unknown")).toBe(false);
  expect(storedVoice("kokoro:am_puck")).toBe("kokoro:am_puck");
  expect(withDefaultVoice({ voice: "retired", templateId: "T1" })).toEqual({ voice: DEFAULTS.voice, templateId: "T1" });
  expect(withDefaultVoice(null)).toEqual({ voice: DEFAULTS.voice });
});
