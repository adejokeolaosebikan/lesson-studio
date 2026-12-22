import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULTS, withDefaultVoice } from "./timing";
import { isKnownVoice, LEGACY_VOICES, pickerVoices, VOICES, voiceName, voiceSampleUrl } from "./voices";

// Fola (Google) is the default the owner chose, with Heart (Kokoro) as her backup. Emma Multilingual is Microsoft's best free voice.
const HEART = "kokoro:af_heart";
const FOLA = "gemini:Fola";
const STEADY = "en-US-EmmaMultilingualNeural";

describe("the voice list", () => {
  it("makes Fola the default, offers her first and Heart second", () => {
    expect(DEFAULTS.voice).toBe(FOLA);
    expect(VOICES[0]).toMatchObject({ id: FOLA, name: "Fola" });
    expect(VOICES[1]).toMatchObject({ id: HEART, name: "Heart" });
  });

  it("only offers the default voice once, with a unique id for every voice", () => {
    const ids = VOICES.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("tells the multilingual Emma apart from the older Emma by name", () => {
    expect(voiceName(STEADY)).not.toBe(voiceName("en-US-EmmaNeural"));
  });

  it("offers only the voices the team approved by ear", () => {
    expect(VOICES.map((v) => v.id)).toEqual([
      FOLA, HEART, STEADY, "en-US-AndrewNeural",
    ]);
  });

  it("keeps the older voices, so lessons that already use them still show a proper name", () => {
    expect(voiceName(HEART)).toBe("Heart");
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
    expect(withDefaultVoice(fromDatabase)).toEqual({ ...fromDatabase, voice: FOLA });
  });

  it("keeps every other setting, including the slide template", () => {
    expect(withDefaultVoice({ templateId: "T1" })).toEqual({ templateId: "T1", voice: FOLA });
  });

  it("copes with a lesson that has no settings yet", () => {
    expect(withDefaultVoice(null)).toEqual({ voice: FOLA });
    expect(withDefaultVoice(undefined)).toEqual({ voice: FOLA });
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

describe("voice samples", () => {
  it("builds a safe file name from a voice id", () => {
    expect(voiceSampleUrl("kokoro:af_heart")).toBe("/voices/kokoro_af_heart.mp3");
    expect(voiceSampleUrl("en-US-AndrewNeural")).toBe("/voices/en-US-AndrewNeural.mp3");
  });

  it("has a listening sample file for every voice the picker can show", () => {
    for (const v of [...VOICES, ...LEGACY_VOICES]) {
      expect(existsSync(path.join(process.cwd(), "public", voiceSampleUrl(v.id))), v.id).toBe(true);
    }
  });
});
