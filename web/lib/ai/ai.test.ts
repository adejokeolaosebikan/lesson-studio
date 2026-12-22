import { describe, expect, it } from "vitest";
import { DESIGN_IDS } from "@/lib/designs";
import { applyFit, designRulesText, fitPrompt, ideasPrompt, normalizeSection, planPrompt, scriptFits } from "@/lib/ai/prompts";
import { getProvider, mockProvider, proposeIdeas, totalWords, writePlan } from "@/lib/ai/provider";
import { slideCount, targetWords } from "@/lib/timing";

const settings = { durationSec: 90, speed: "normal" as const };

describe("prompts", () => {
  it("ideas prompt carries the idea and, when given, earlier titles and feedback", () => {
    const p = ideasPrompt("teach git branches", [{ title: "Old one", hook: "", objective: "", audience: "", angle: "" }], "more practical");
    expect(p).toContain("teach git branches");
    expect(p).toContain("- Old one");
    expect(p).toContain("more practical");
    expect(ideasPrompt("x")).not.toContain("Earlier suggestions");
  });

  it("plan prompt asks for the right slide count and word budget", () => {
    const n = slideCount(settings.durationSec), total = targetWords(settings, n);
    const p = planPrompt({ proposal: { title: "T" }, idea: "i", settings });
    expect(p).toContain(`Exactly ${n} sections`);
    expect(p).toContain(`about ${total} words`);
  });

  it("directs tables, captions and commands without changing source evidence", () => {
    const prompt = (sources: string) => planPrompt({ proposal: { title: "T" }, idea: "i", settings, sources });
    const csv = "Site,Count\nEast,30\nWest,12";
    expect(prompt(csv)).toContain(csv);
    const groups = "[Note: scores]\nTeam,Day,Points\nRed,1,2\nBlue,1,5\nRed,2,3\nBlue";
    expect(prompt(groups)).toContain("last record is incomplete");
    expect(prompt(groups + ",2,4")).not.toContain("last record is incomplete");
    expect(prompt(groups.replace("Red,2", "Green,2"))).not.toContain("last record is incomplete");
    expect(prompt(csv)).toContain("For delimited data");
    expect(prompt(csv)).toContain("show that exact cell under its header");
    expect(prompt("00:01:21,000 --> 00:01:23,300\nFrom this diagram")).toContain("Rejoin adjacent captions");
    expect(prompt("... elif count == 1:")).toContain("Use decision cards");
    expect(prompt("// Expected output: 4")).toContain("resulting output side by side");
    expect(prompt("Release notes for version 2")).toContain("match a specific need");
    expect(prompt("$ pwd\n/tmp")).toContain("Distinguish prompt from typed input");
    expect(prompt("Two clauses, one sentence.")).not.toContain("For delimited data");
  });

  it("design rules list every design and the cover rule", () => {
    const rules = designRulesText();
    for (const id of DESIGN_IDS) expect(rules).toContain(`  ${id} `);
    expect(rules).toContain("cover slide");
  });

  it("normalizeSection falls back to bullets for unknown designs and clips lists", () => {
    const s = normalizeSection({ design: "mystery", heading: "H", points: ["a", "b", "c", "d", "e", "f"], narration: "n" });
    expect(s.design).toBe("bullets");
    expect(s.points).toHaveLength(5);
    const c = normalizeSection({ design: "cards", heading: "H", cards: Array.from({ length: 9 }, () => ({ title: "t", items: Array(9).fill("i") })) });
    expect(c.cards).toHaveLength(6);
    expect(c.cards?.[0].items).toHaveLength(6);
  });

  it("applyFit keeps the old narration unless the answer has the right shape", () => {
    const secs = [normalizeSection({ design: "cover", heading: "a", narration: "old1" }), normalizeSection({ design: "cover", heading: "b", narration: "old2" })];
    expect(applyFit(secs, ["new1", "new2"]).map((s) => s.narration)).toEqual(["new1", "new2"]);
    expect(applyFit(secs, ["only one"]).map((s) => s.narration)).toEqual(["old1", "old2"]);
    expect(applyFit(secs, "nope").map((s) => s.narration)).toEqual(["old1", "old2"]);
    expect(fitPrompt(secs, settings)).toContain("JSON array of 2 narration strings");
  });
});

describe("mock provider", () => {
  it("is the default; anthropic needs a key; unknown names are refused", () => {
    const saved = { p: process.env.AI_PROVIDER, k: process.env.ANTHROPIC_API_KEY };
    try {
      delete process.env.AI_PROVIDER;
      expect(getProvider().name).toBe("mock");

      process.env.AI_PROVIDER = "anthropic";
      delete process.env.ANTHROPIC_API_KEY;
      expect(() => getProvider()).toThrow(/ANTHROPIC_API_KEY/);
      process.env.ANTHROPIC_API_KEY = "sk-ant-test";
      expect(getProvider().name).toBe("anthropic");

      process.env.AI_PROVIDER = "something-else";
      expect(() => getProvider()).toThrow(/isn't a known setting/);
    } finally {
      for (const [name, v] of [["AI_PROVIDER", saved.p], ["ANTHROPIC_API_KEY", saved.k]] as const) {
        if (v === undefined) delete process.env[name]; else process.env[name] = v;
      }
    }
  });

  it("proposes three ideas", async () => {
    const ideas = await proposeIdeas(mockProvider, "how to run a good stand-up meeting");
    expect(ideas).toHaveLength(3);
    expect(ideas.every((i) => i.title && i.hook && i.objective)).toBe(true);
  });

  it("writes a plan with the right slide count that already fits the length", async () => {
    for (const durationSec of [60, 90, 120, 180]) {
      const st = { durationSec, speed: "normal" as const };
      const plan = await writePlan(mockProvider, { proposal: { title: "Standing up well" }, idea: "x", settings: st });
      expect(plan).not.toBeNull();
      expect(plan!.sections).toHaveLength(slideCount(durationSec));
      expect(plan!.sections[0].design).toBe("cover");
      expect(scriptFits(plan!.sections, st)).toBe(true);
      expect(Math.abs(totalWords(plan!) - targetWords(st, plan!.sections.length))).toBeLessThan(plan!.sections.length * 2);
    }
  });
});
