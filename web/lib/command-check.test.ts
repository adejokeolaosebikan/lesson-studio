import { describe, expect, it } from "vitest";
import { checkNamedThings, namedThings, unverifiedNames } from "@/lib/command-check";

describe("namedThings", () => {
  it("finds slash commands, files, paths and plugin ids", () => {
    const t = "Run /plugin install meeting-intelligence@acme-tools, then open SKILL.md and ~/.claude/skills/debrief/ or /debrief:run.";
    const got = namedThings(t);
    expect(got).toEqual(expect.arrayContaining(["/plugin", "meeting-intelligence@acme-tools", "SKILL.md", "~/.claude/skills/debrief", "/debrief:run"]));
  });
  it("ignores ordinary words, owner/repo, and, or and emails", () => {
    expect(namedThings("Use this and/or that, from acme/tools. Email a@b.com. It takes 24/7 care.")).toEqual([]);
  });
});

describe("unverifiedNames", () => {
  const sources = "/plugin marketplace add acme/tools\n/plugin install meeting-intelligence@acme-tools\nSKILL.md";
  it("passes names that are in the sources, in any case", () => {
    expect(unverifiedNames("Run /plugin install meeting-intelligence@acme-tools and read skill.md", sources)).toEqual([]);
  });
  it("flags a command or file that is not there", () => {
    expect(unverifiedNames("Run /summarize then open config.json", sources)).toEqual(["/summarize", "config.json"]);
  });
});

describe("checkNamedThings", () => {
  it("says nothing without sources, and names the slide when something is made up", () => {
    const slides = [{ heading: "Install", narration: "Type /fakecmd now." }, { heading: "ok", narration: "Open SKILL.md" }];
    expect(checkNamedThings(slides, "")).toEqual([]);
    const notes = checkNamedThings(slides, "SKILL.md is the file");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("Slide 1");
    expect(notes[0]).toContain("/fakecmd");
  });
});
