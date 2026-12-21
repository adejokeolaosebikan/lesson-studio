import { describe, expect, it } from "vitest";
import { validBeats } from "@/lib/beats";
import { applyFit, normalizeRevision, normalizeSection } from "@/lib/ai/prompts";
import { applyRevision } from "@/lib/slides-edit";

const cards = [{ title: "Without", body: "a", tag: "without" }, { title: "With", body: "b", tag: "with" }];
const narration = "Here is the problem. Without it, messages drift. With it, they match.";
const beats = [{ say: "Here is the problem." }, { say: "Without it, messages drift.", show: 1 }, { say: "With it, they match.", show: 2 }];
const slide = { design: "compare", heading: "H", narration, cards, beats };

describe("validBeats", () => {
  it("accepts beats that add up to the narration and show every card in order", () => {
    expect(validBeats(beats, narration, "compare", 2)).toEqual(beats);
  });
  it("rejects beats that no longer match the narration", () => {
    expect(validBeats(beats, narration + " Extra.", "compare", 2)).toBeUndefined();
  });
  it("rejects a card shown twice, out of order, or out of range", () => {
    const b = (shows: (number | undefined)[]) => shows.map((show, i) => ({ say: `S${i}.`, ...(show ? { show } : {}) }));
    const n = (shows: (number | undefined)[]) => shows.map((_, i) => `S${i}.`).join(" ");
    expect(validBeats(b([1, 1]), n([1, 1]), "compare", 2)).toBeUndefined();
    expect(validBeats(b([2, 1]), n([2, 1]), "compare", 2)).toBeUndefined();
    expect(validBeats(b([1, 3]), n([1, 3]), "compare", 2)).toBeUndefined();
  });
  it("rejects a build-up slide that leaves a card unintroduced, but allows it on other designs", () => {
    const partial = [{ say: "One.", show: 1 }, { say: "Two." }];
    expect(validBeats(partial, "One. Two.", "compare", 2)).toBeUndefined();
    expect(validBeats(partial, "One. Two.", "cards", 2)).toEqual(partial);
  });
  it("ignores whitespace differences", () => {
    expect(validBeats(beats, "Here is the problem.   Without it, messages drift.\nWith it, they match.", "compare", 2)).toEqual(beats);
  });
});

describe("beats survive and fall away correctly", () => {
  it("normalizeSection keeps valid beats and drops invalid ones", () => {
    expect(normalizeSection(slide).beats).toEqual(beats);
    expect(normalizeSection({ ...slide, narration: "Changed by hand." }).beats).toBeUndefined();
  });
  it("applyFit rewriting the narration drops the beats", () => {
    const s = normalizeSection(slide);
    expect(applyFit([s], ["A shorter version."])[0].beats).toBeUndefined();
    expect(applyFit([s], [s.narration])[0].beats).toBeUndefined();
  });
  it("a revision that leaves beats out keeps the old ones when the narration is unchanged", () => {
    const original = normalizeSection(slide);
    const r = normalizeRevision({ heading: "New", narration, cards }, original)!;
    expect(r.beats).toEqual(beats);
  });
  it("a revision with new narration and no beats has none", () => {
    const original = normalizeSection(slide);
    const r = normalizeRevision({ heading: "New", narration: "Totally new words.", cards }, original)!;
    expect(r.beats).toBeUndefined();
  });
  it("applyRevision drops beats when the voiceover it falls back to differs", () => {
    const original = normalizeSection({ ...slide, narration: "Old voiceover." , beats: undefined });
    const revised = { ...normalizeSection({ ...slide, narration: "" }), beats };
    expect(applyRevision(original, revised).beats).toBeUndefined();
  });
});
