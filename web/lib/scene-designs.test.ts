import { describe, expect, it } from "vitest";
import { DESIGN_IDS, DESIGNS } from "@/lib/designs";
import { designRulesText, normalizeSection } from "@/lib/ai/prompts";

describe("scene designs", () => {
  it("are known designs, so the AI can pick them and a saved slide keeps them", () => {
    for (const id of ["flow", "compare", "command", "chat"] as const) {
      expect(DESIGN_IDS).toContain(id);
      expect(designRulesText()).toContain(DESIGNS[id].label);
      const s = normalizeSection({ design: id, heading: "h", cards: [{ title: "t", body: "/commit", tag: "with" }], narration: "n" });
      expect(s.design).toBe(id);
      expect(s.cards?.[0]).toMatchObject({ body: "/commit", tag: "with" });
    }
  });
  it("tell the writer a command card holds the exact command", () => {
    expect(DESIGNS.command.describe).toContain("character for character");
    expect(DESIGNS.compare.describe).toContain("without");
  });
});
