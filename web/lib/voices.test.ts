import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULTS, withDefaultVoice } from "./timing";
import { isKnownVoice, LEGACY_VOICES, pickerVoices, VOICES, voiceName } from "./voices";

// Heart (Kokoro) won the team's blind listening test and is the default. Emma Multilingual is Microsoft's best free voice and Heart's backup.
const HEART = "kokoro:af_heart";
const STEADY = "en-US-EmmaMultilingualNeural";

describe("the voice list", () => {
  it("makes Heart the default and offers her first", () => {
    expect(DEFAULTS.voice).toBe(HEART);
    expect(VOICES[0].id).toBe(HEART);
  });

  it("only offers the default voice once, with a unique id for every voice", () => {
    const ids = VOICES.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("tells the multilingual Emma apart from the older Emma by name", () => {
    expect(voiceName(STEADY)).not.toBe(voiceName("en-US-EmmaNeural"));
  });

  it("offers only the voices the team approved by ear", () => {
    expect(VOICES.slice(0,5).map((v) => v.id)).toEqual([
      HEART, STEADY, "en-US-AndrewNeural", "en-US-EricNeural", "en-US-RogerNeural",
    ]);
  });

  it("exposes only installed optional engines", () => {
    const qwen = process.env.NEXT_PUBLIC_QWEN === "1" ? 9 : 0;
    const onnx = process.env.NEXT_PUBLIC_KOKORO_ONNX === "1" ? 7 : 0;
    expect(VOICES.filter(v => v.id.startsWith("qwen_"))).toHaveLength(qwen);
    expect(VOICES).toHaveLength(5 + qwen + onnx);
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
    expect(withDefaultVoice(fromDatabase)).toEqual({ ...fromDatabase, voice: HEART });
  });

  it("keeps every other setting, including the slide template", () => {
    expect(withDefaultVoice({ templateId: "T1" })).toEqual({ templateId: "T1", voice: HEART });
  });

  it("copes with a lesson that has no settings yet", () => {
    expect(withDefaultVoice(null)).toEqual({ voice: HEART });
    expect(withDefaultVoice(undefined)).toEqual({ voice: HEART });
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
