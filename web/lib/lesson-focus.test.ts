import { describe, expect, it } from "vitest";
import { lessonFocusRules, subjectOf, titleRulesForIdeas } from "@/lib/lesson-focus";

const facts = "[Note: Facts: acme/tools]\nFacts read from https://github.com/acme/tools (branch main).\nName: meeting-intelligence\nKind: Claude Code plugin\nWhat it says it does: x";

describe("lesson focus", () => {
  it("finds the subject from the GitHub facts or an uploaded skill", () => {
    expect(subjectOf(facts)).toEqual({ name: "meeting-intelligence", kind: "plugin" });
    expect(subjectOf("[Skill: giving-feedback]\nbody")).toEqual({ name: "giving-feedback", kind: "skill" });
    expect(subjectOf("[Note: Pasted]\nhello")).toBeNull();
    expect(subjectOf(undefined)).toBeNull();
  });
  it("tells the writer to use the real name in direct titles", () => {
    expect(titleRulesForIdeas(facts)).toContain('"How to install meeting-intelligence"');
    expect(lessonFocusRules(facts)).toContain("copied character for character");
  });
  it("adds nothing when no skill or plugin is referenced", () => {
    expect(titleRulesForIdeas("[Note: x]\nhi")).toBe("");
    expect(lessonFocusRules("")).toBe("");
  });
});

import { ideasPrompt, planPrompt } from "@/lib/ai/prompts";

describe("prompts use the focus rules", () => {
  const st = { durationSec: 90, speed: "normal" as const };
  it("puts the title rule in the ideas prompt and the how-to rules in the outline prompt only when a skill or plugin is referenced", () => {
    expect(ideasPrompt("teach it", [], "", facts)).toContain("How to install meeting-intelligence");
    expect(planPrompt({ proposal: { title: "t" }, idea: "i", settings: st, sources: facts })).toContain("how-to for builders");
    expect(ideasPrompt("teach it")).not.toContain("How to install");
    expect(planPrompt({ proposal: { title: "t" }, idea: "i", settings: st })).not.toContain("how-to for builders");
  });
});

import { titleWithName } from "@/lib/lesson-focus";
describe("titleWithName", () => {
  it("puts the real name in a title that lacks it, and leaves others alone", () => {
    expect(titleWithName("Install and run your first code review", facts.replace("meeting-intelligence", "code-review"))).toBe("code-review: Install and run your first code review");
    expect(titleWithName("How to install code-review", facts.replace("meeting-intelligence", "code-review"))).toBe("How to install code-review");
    expect(titleWithName("How to install MEETING-INTELLIGENCE", facts)).toBe("How to install MEETING-INTELLIGENCE");
    expect(titleWithName("Anything", "no subject")).toBe("Anything");
  });
});

describe("sources as a browser sends them", () => {
  it("still finds the subject when every line break is \\r\\n (a submitted form does that)", () => {
    expect(subjectOf(facts.replace(/\n/g, "\r\n"))).toEqual({ name: "meeting-intelligence", kind: "plugin" });
    expect(titleWithName("Make a clean commit", facts.replace(/\n/g, "\r\n"))).toBe("meeting-intelligence: Make a clean commit");
    expect(titleRulesForIdeas(facts.replace(/\n/g, "\r\n"))).toContain("meeting-intelligence");
  });
});
