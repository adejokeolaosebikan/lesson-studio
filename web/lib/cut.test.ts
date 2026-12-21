import { expect, it } from "vitest";
import { buildCut, editPassage, passage, validScene, type Cut, type Scene } from "./cut";
import { DEFAULTS } from "./timing";

const first = { heading: "Start", points: [], design: "cover" as const, narration: "Hello, world!" };
const source: Cut = { title: "Voice", objective: "", revision: 2, settings: { ...DEFAULTS, music: true },
  sections: [first, { ...first, narration: "Second." }] };
const own = () => true;
const take = { src: "/api/slide-voice/" + "a".repeat(36) + "/" + "b".repeat(36) + "/take.wav", seconds: 8 };

it("selects complete words using absolute, half-open timestamps and preserves written punctuation", () => {
  const chapter = { start: 1, voice: "Ryan", words: [
    { text: "Hello", start: 2, end: 2.6 }, { text: "world", start: 2.6, end: 3 },
  ] };
  expect(passage(first.narration, chapter, 2.6, 3)).toEqual({ start: 7, end: 13 });
  expect(passage(first.narration, chapter, 1, 2)).toBeNull();
  expect(passage("Rewritten text.", chapter, 2, 3)).toBeNull();
  expect(passage("Hello, — world!", chapter, 2.2, 2.8)).toEqual({ start: 0, end: 15 });
});

it("rejects bad DSP values, unowned media, simultaneous takes and unspeakable scripts", () => {
  for (const patch of [{ gain: NaN }, { pitch: 10 }, { pace: 0 }, { narration: "..." }, { cue: "noise" },
    { reference: take, recording: take }, { speaker: "invalid" }, { recording: { src: "file:test" } }])
    expect(validScene({ ...first, ...patch } as Scene, own)).toBe(false);
  expect(validScene({ ...first, reference: take }, () => false)).toBe(false);
  expect(validScene({ ...first, recording: take }, own)).toBe(true);
  expect(buildCut(source, { ...source, sections: [] }, own, own)).toBeNull();
  expect(buildCut(source, { ...source, revision: 5, title: "spoof" }, own, own)).toMatchObject({ revision: 2, title: "Voice" });
});

it("moves existing tone edits with later words and rejects overlaps and null filter values", () => {
  const tone = { first: 1, end: 2, pitch: 2, gain: -3 };
  const edit = editPassage({ ...first, tones: [tone] }, { start: 0, end: 6 }, "Hi there,", 0, 0);
  expect(edit.tones).toEqual([{ ...tone, first: 2, end: 3 }]);
  expect(validScene({ ...first, ...edit }, own)).toBe(true);
  expect(validScene({ ...first, tones: [tone, tone] }, own)).toBe(false);
  expect(validScene(JSON.parse('{"narration":"Hello","pitch":null}'), own)).toBe(false);
});
