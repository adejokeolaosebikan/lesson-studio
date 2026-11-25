import { describe, expect, it } from "vitest";
import { normalizeSection } from "@/lib/ai/prompts";
import { applyRevision, diffSections, moveItem } from "@/lib/slides-edit";

const slide = normalizeSection({
  design: "cards", heading: "Why it fails", subtitle: "Three reasons", narration: "Say it plainly.",
  cards: [{ title: "Vague", body: "Too vague to act on", items: [] }, { title: "Late", body: "Too late to help", items: [] }],
});

describe("diffSections", () => {
  it("is empty when nothing changed", () => {
    expect(diffSections(slide, { ...slide })).toEqual([]);
  });

  it("reports only the fields that changed, in reading order", () => {
    const after = { ...slide, heading: "Why it fails often", narration: "Say it plainly, then stop.", cards: [{ ...slide.cards![0], body: "Too vague" }, slide.cards![1]] };
    const labels = diffSections(slide, after).map((c) => c.label);
    expect(labels).toEqual(["Slide title", "Card 1 text", "Voiceover"]);
  });

  it("shows before and after text", () => {
    const [c] = diffSections(slide, { ...slide, subtitle: "Two reasons" });
    expect(c).toMatchObject({ key: "subtitle", before: "Three reasons", after: "Two reasons" });
  });

  it("notices added and removed cards", () => {
    const added = diffSections(slide, { ...slide, cards: [...slide.cards!, { title: "Long", body: "Too long", items: [] }] });
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ label: "Card 3", before: "(none)" });
    const removed = diffSections(slide, { ...slide, cards: [slide.cards![0]] });
    expect(removed[0]).toMatchObject({ label: "Card 2", after: "(removed)" });
  });

  it("ignores whitespace-only differences", () => {
    expect(diffSections(slide, { ...slide, heading: "  Why it fails " })).toEqual([]);
  });
});

describe("moveItem", () => {
  it("moves an item and does not change the original", () => {
    const a = ["a", "b", "c", "d"];
    expect(moveItem(a, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(a, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(a).toEqual(["a", "b", "c", "d"]);
  });

  it("clamps out-of-range targets and ignores bad sources", () => {
    expect(moveItem(["a", "b", "c"], 0, 99)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, -5)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });
});

describe("applyRevision", () => {
  it("keeps the original title and voiceover when the AI blanks them", () => {
    const out = applyRevision(slide, { ...slide, heading: " ", narration: "" });
    expect(out.heading).toBe("Why it fails");
    expect(out.narration).toBe("Say it plainly.");
  });

  it("takes the AI's changes otherwise", () => {
    const out = applyRevision(slide, { ...slide, heading: "New title", narration: "New voiceover." });
    expect(out.heading).toBe("New title");
    expect(out.narration).toBe("New voiceover.");
  });
});
