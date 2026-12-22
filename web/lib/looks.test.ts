import { describe, expect, it } from "vitest";
import { normalizeSection, normalizeRevision } from "./ai/prompts";
import { validLook } from "./looks";

const cards = (...tags: string[]) => tags.map((tag, i) => ({ title: `card ${i}`, tag }));
const plain = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `card ${i}`, body: "text" }));

describe("slide looks", () => {
  it("keeps a look that suits the design and its cards", () => {
    expect(validLook("timeline", "flow", plain(4))).toBe("timeline");
    expect(validLook("crossout", "compare", cards("without", "with", "without", "with"))).toBe("crossout");
    expect(validLook("lit", "steps", plain(3))).toBe("lit");
  });

  it("drops a look on the wrong design, with unsuitable cards, or unknown", () => {
    expect(validLook("lit", "flow", plain(3))).toBeUndefined();
    expect(validLook("timeline", "flow", plain(2))).toBeUndefined();
    expect(validLook("crossout", "compare", cards("without", "without", "with"))).toBeUndefined();
    expect(validLook("lit", "steps", plain(6))).toBeUndefined();
    expect(validLook("toString", "steps", plain(3))).toBeUndefined();
  });

  it("survives saving and an AI rewrite that leaves it out", () => {
    const s = normalizeSection({ design: "steps", heading: "Run it", cards: plain(3), look: "lit", narration: "Do it." });
    expect(s.look).toBe("lit");
    expect(normalizeSection(s as unknown as Record<string, unknown>).look).toBe("lit");
    const rest: Record<string, unknown> = { ...s };
    delete rest.look;
    expect(normalizeRevision(rest, s)?.look).toBe("lit");
  });

  it("leaves a slide with no look alone", () => {
    expect("look" in normalizeSection({ design: "steps", heading: "Run it", cards: plain(3) })).toBe(false);
  });
});
