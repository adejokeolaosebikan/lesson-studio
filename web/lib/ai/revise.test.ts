import { describe, expect, it } from "vitest";
import { normalizeRevision, normalizeSection, revisePrompt } from "@/lib/ai/prompts";
import { mockProvider, reviseSlide } from "@/lib/ai/provider";
import { diffSections } from "@/lib/slides-edit";
import { words } from "@/lib/timing";

const original = normalizeSection({
  design: "cards", heading: "Why it fails", subtitle: "Three reasons",
  narration: "Feedback fails when it is vague, late, or too long, so keep it short, specific, and close to the moment.",
  cards: [{ title: "Vague", body: "Too vague to act on", items: [] }, { title: "Late", body: "Too late to help", items: [] }],
});

describe("revisePrompt", () => {
  it("carries the request, the selection, the slide and the word budget", () => {
    const p = revisePrompt({ section: original, instruction: "make it shorter", selectedText: "Too vague", narrationWords: 42 });
    expect(p).toContain("make it shorter");
    expect(p).toContain('"Too vague"');
    expect(p).toContain("about 42 words");
    expect(p).toContain(JSON.stringify(original));
  });

  it("leaves out the selection block when nothing was selected", () => {
    expect(revisePrompt({ section: original, instruction: "x", narrationWords: 40 })).not.toContain("had selected");
  });
});

describe("normalizeRevision", () => {
  it("rejects answers that are not a slide object", () => {
    expect(normalizeRevision(null, original)).toBeNull();
    expect(normalizeRevision("text", original)).toBeNull();
    expect(normalizeRevision([1, 2], original)).toBeNull();
  });

  it("keeps the original title and voiceover when the answer leaves them blank, and the design when unnamed", () => {
    const r = normalizeRevision({ heading: "", narration: "" }, original)!;
    expect(r.heading).toBe("Why it fails");
    expect(r.narration).toBe(original.narration);
    expect(r.design).toBe("cards");
  });
});

describe("mock revise", () => {
  it("'shorter' cuts the voiceover and shows up as a voiceover change", async () => {
    const r = (await reviseSlide(mockProvider, { section: original, instruction: "make the voiceover shorter", narrationWords: 20 }))!;
    expect(words(r.narration)).toBeLessThan(words(original.narration));
    expect(diffSections(original, r).map((c) => c.key)).toEqual(["narration"]);
  });

  it("any other request leaves a visible note and keeps everything else", async () => {
    const r = (await reviseSlide(mockProvider, { section: original, instruction: "use a workplace example", narrationWords: 20 }))!;
    expect(r.narration).toContain("use a workplace example");
    expect(r.cards).toEqual(original.cards);
  });

  it("uppercases a selected piece of the title so the change is visible", async () => {
    const r = (await reviseSlide(mockProvider, { section: original, instruction: "emphasise", selectedText: "fails", narrationWords: 20 }))!;
    expect(r.heading).toBe("Why it FAILS");
  });
});
