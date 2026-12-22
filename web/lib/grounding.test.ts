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

it("allows a quote to span consecutive timed captions, preserving the actual speech", () => {
  const srt = "One change to the weight\r\n\r\n12\r\n00:00:12,050 --> 00:00:15,550\r\naffects the final cost.";
  expect(quoteFound("weight affects the final cost", srt)).toBe(true);
  expect(quoteFound("weight reduces the final cost", srt)).toBe(false);
  expect(quoteFound("weight affects the final cost", srt.replace("12\r", "omitted speech\r"))).toBe(false);
});

it("reads through markup without dropping qualifications from a quote", () => {
  expect(quoteFound("return a truthy value", "return a [truthy](/glossary/truthy) value")).toBe(true);
  expect(quoteFound("f-strings have changed", ":term:`f-strings <f-string>` have changed")).toBe(true);
  expect(quoteFound("return a truthy value", "return a [truthy](/docs/truthy) conditional value")).toBe(false);
  expect(quoteFound("may be read", "may (in some cases) be read")).toBe(false);
});

it("binds short chart keys to adjacent rows, a visible group and exact signed values", () => {
  const table = "key,band,value\nA,1-2,-2.3\nBB,1-2,2.6\nC,2-3,3.1";
  const cards = [{ title: "A", body: "-2.3" }, { title: "BB", body: "2.6" }];
  const test = (items = cards, heading = "Band 1-2", source = "A,1-2,-2.3 BB,1-2,2.6") =>
    checkGrounding([{ design: "cover" }, { design: "cards", heading, source, cards: items }, { design: "cards" }], table).notes;
  expect(test()).toEqual([]);
  expect(test([...cards].reverse())).toHaveLength(1);
  expect(test(cards, "Band 11-2")).toHaveLength(1);
  expect(test([{ ...cards[0], body: "2.3" }, cards[1]], "Band 1-2", "A,1-2,2.3 BB,1-2,2.6")).toHaveLength(1);
  expect(test(cards, "Band 1-2", "A,1-2,-2.3 C,2-3,3.1")).toHaveLength(1);
});
