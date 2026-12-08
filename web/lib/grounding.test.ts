import { describe, expect, it } from "vitest";
import { checkGrounding, quoteFound, quoteSupports } from "./grounding";

const refs = "Stress Test. Adapt the adversarial persona review-and-fix loop to the user's actual task. Find consequential weaknesses, apply authorized improvements.";

describe("quoteFound", () => {
  it("matches a real quote however it is cased or punctuated", () => {
    expect(quoteFound("find consequential weaknesses", refs)).toBe(true);
    expect(quoteFound("Adapt the adversarial persona review and fix loop", refs)).toBe(true);
  });
  it("rejects made-up, missing and too-short quotes", () => {
    expect(quoteFound("it makes your skill ten times faster", refs)).toBe(false);
    expect(quoteFound(undefined, refs)).toBe(false);
    expect(quoteFound("stress test", refs)).toBe(false);
  });
});

describe("checkGrounding", () => {
  const secs = [
    { design: "cover" }, { design: "cards", heading: "Find consequential weaknesses", source: "find consequential weaknesses" }, { design: "cards", heading: "Faster", source: "it makes skills faster" },
    { design: "bullets", screen: 1 }, { design: "cards" },
  ];
  it("flags teaching slides without a real quote, skips cover, screens and the recap, and removes the quotes", () => {
    const r = checkGrounding(secs, refs);
    expect(r.notes).toEqual(["Slide 3 explains something that isn't backed by a line in your references. Check it, or add the source."]);
    expect(r.sections.every((s) => !("source" in s))).toBe(true);
  });
  it("tells the author once when there are no references", () => {
    const r = checkGrounding(secs, "  ");
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toContain("no references");
  });
});

describe("quoteSupports", () => {
  it("accepts a slide that says what its quote says", () => {
    expect(quoteSupports("Record distinct findings with a stable ID, severity, precise location", "Each finding has a stable ID, severity, and precise location")).toBe(true);
  });
  it("rejects a real quote that the slide isn't about", () => {
    expect(quoteSupports("Apply fixes only when authorized.", "Stop at findings. Critique-only mode reports them and changes nothing.")).toBe(false);
    expect(quoteSupports(undefined, "anything")).toBe(false);
  });
  it("flags it in checkGrounding", () => {
    const r = checkGrounding([{ design: "cover" }, { design: "cards", heading: "Stop at findings", source: "find consequential weaknesses" }, { design: "cards" }], refs);
    expect(r.notes).toEqual(["Slide 2 quotes your references, but the quote isn't what the slide says. Check the slide says what the reference says."]);
  });
});
