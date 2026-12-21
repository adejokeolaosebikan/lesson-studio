import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULTS, withDefaultVoice } from "./timing";
import { isKnownVoice, LEGACY_VOICES, pickerVoices, VOICES, voiceName } from "./voices";

const GOOGLE = "google:en-US-Neural2-F";
const HEART = "kokoro:af_heart";
const STEADY = "en-US-EmmaMultilingualNeural";

describe("the voice list", () => {
  it("offers Google first and Kokoro second even when optional legacy engines are installed", () => {
    expect(DEFAULTS.voice).toBe(GOOGLE);
    expect(VOICES.map(v => v.id)).toEqual([GOOGLE, HEART]);
    expect(pickerVoices(STEADY).map(v => v.id)).toEqual([GOOGLE, HEART, STEADY]);
  });

  it("tells the multilingual Emma apart from the older Emma by name", () => {
    expect(voiceName(STEADY)).not.toBe(voiceName("en-US-EmmaNeural"));
  });

  it("keeps the older voices, so lessons that already use them still show a proper name", () => {
    expect(voiceName(HEART)).toBe("Kokoro Premium");
    expect(voiceName("en-US-JennyNeural")).toBe("Jenny");
    expect(voiceName("en-US-ChristopherNeural")).toBe("Christopher");
  });

  it("is the same default the video maker uses (worker/render/config.py)", () => {
    const config = readFileSync(path.join(__dirname, "..", "..", "worker", "render", "config.py"), "utf8");
    expect(config).toContain(`DEFAULT_VOICE = "${DEFAULTS.voice}"`);
  });
});

describe("withDefaultVoice", () => {
  it("replaces the database's built-in Jenny, which new lessons are created with", () => {
    const fromDatabase = { durationSec: 90, voice: "en-US-JennyNeural", speed: "normal", captions: true };
    expect(withDefaultVoice(fromDatabase)).toEqual({ ...fromDatabase, voice: GOOGLE });
  });

  it("keeps every other setting, including the slide template", () => {
    expect(withDefaultVoice({ templateId: "T1" })).toEqual({ templateId: "T1", voice: GOOGLE });
  });

  it("copes with a lesson that has no settings yet", () => {
    expect(withDefaultVoice(null)).toEqual({ voice: GOOGLE });
    expect(withDefaultVoice(undefined)).toEqual({ voice: GOOGLE });
  });
});


describe("the voice picker", () => {
  it("shows just the approved voices to a lesson that uses one of them", () => {
    expect(pickerVoices(HEART).map((v) => v.id)).toEqual(VOICES.map((v) => v.id));
  });

  it("also shows an older voice while a lesson is still using it, so the choice isn't silently lost", () => {
    const shown = pickerVoices("en-US-JennyNeural");
    expect(shown.map((v) => v.id)).toEqual([...VOICES.map((v) => v.id), "en-US-JennyNeural"]);
    expect(shown[shown.length - 1].note).toMatch(/older/i);
  });

  it("copes with a voice id it has never heard of", () => {
    const shown = pickerVoices("en-US-SomethingNew");
    expect(shown[shown.length - 1]).toMatchObject({ id: "en-US-SomethingNew" });
  });

  it("accepts every approved and older voice when saving, and nothing else", () => {
    for (const v of [...VOICES, ...LEGACY_VOICES]) expect(isKnownVoice(v.id)).toBe(true);
    expect(isKnownVoice("en-US-Nope")).toBe(false);
  });
});
