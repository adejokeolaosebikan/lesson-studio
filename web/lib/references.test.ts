import { describe, expect, it } from "vitest";
import { clip, combineReferences, MAX_PER_REFERENCE, parseFrontMatter, referenceFromPaste, referenceFromText, referenceNames, referencesFromZipEntries, sizeLabel } from "./references";

const SKILL = `---
name: giving-feedback
description: "How to give feedback that lands"
---
# Giving feedback

Be specific. Say what you saw.`;

describe("parseFrontMatter", () => {
  it("reads name and description, and strips quotes", () => {
    const { meta, body } = parseFrontMatter(SKILL);
    expect(meta.name).toBe("giving-feedback");
    expect(meta.description).toBe("How to give feedback that lands");
    expect(body.startsWith("# Giving feedback")).toBe(true);
  });
  it("joins a folded description", () => {
    const { meta } = parseFrontMatter("---\nname: a\ndescription: >\n  first part\n  second part\n---\nbody");
    expect(meta.description).toBe("first part second part");
  });
  it("copes with Windows line endings and no header", () => {
    expect(parseFrontMatter("---\r\nname: x\r\n---\r\nhi").meta.name).toBe("x");
    expect(parseFrontMatter("just text").body).toBe("just text");
  });
});

describe("referenceFromText", () => {
  it("treats SKILL.md as a skill with its name and description", () => {
    const r = referenceFromText("SKILL.md", SKILL)!;
    expect(r.kind).toBe("skill");
    expect(r.name).toBe("giving-feedback");
    expect(r.detail).toBe("How to give feedback that lands");
    expect(r.text).not.toContain("---");
  });
  it("names a plain file after the file", () => {
    const r = referenceFromText("notes.md", "Some notes")!;
    expect(r.kind).toBe("file");
    expect(r.name).toBe("notes");
  });
  it("ignores an empty file", () => {
    expect(referenceFromText("a.md", "---\nname: x\n---\n")).toBeNull();
  });
});

describe("referenceFromPaste", () => {
  it("makes a note named after its first line", () => {
    expect(referenceFromPaste("# Plan\nmore")!.name).toBe("Plan");
    expect(referenceFromPaste("   ")).toBeNull();
  });
});

describe("referencesFromZipEntries", () => {
  it("keeps SKILL.md files and skips the rest and hidden folders", () => {
    const refs = referencesFromZipEntries([
      { path: "plugin/skills/feedback/SKILL.md", text: SKILL },
      { path: "plugin/README.md", text: "readme" },
      { path: "plugin/.git/notes.md", text: "hidden" },
      { path: "plugin/logo.png", text: "x" },
    ]);
    expect(refs).toHaveLength(1);
    expect(refs[0].name).toBe("giving-feedback");
  });
  it("falls back to markdown files when there is no skill", () => {
    const refs = referencesFromZipEntries([{ path: "a/README.md", text: "hello" }, { path: "a/b.txt", text: "there" }]);
    expect(refs.map((r) => r.name)).toEqual(["README", "b"]);
  });
  it("names a skill without a header after its folder", () => {
    const refs = referencesFromZipEntries([{ path: "skills/pricing/SKILL.md", text: "Do the thing" }]);
    expect(refs[0].name).toBe("pricing");
  });
});

describe("combineReferences", () => {
  const big = (n: number) => "word ".repeat(n);
  it("labels each reference", () => {
    const c = combineReferences([referenceFromText("SKILL.md", SKILL)!, referenceFromPaste("my note")!]);
    expect(c.text).toContain("[Skill: giving-feedback]");
    expect(c.text).toContain("[Note: my note]");
    expect(c.trimmed).toBe(false);
    expect(c.included).toBe(2);
  });
  it("cuts one long reference and says so", () => {
    const c = combineReferences([referenceFromPaste(big(10000))!]);
    expect(c.text.length).toBeLessThanOrEqual(MAX_PER_REFERENCE + 100);
    expect(c.trimmed).toBe(true);
  });
  it("stops at the overall limit", () => {
    const refs = Array.from({ length: 6 }, () => referenceFromPaste(big(2500))!);
    const c = combineReferences(refs, 20000);
    expect(c.text.length).toBeLessThanOrEqual(20000);
    expect(c.included).toBeLessThan(6);
    expect(c.trimmed).toBe(true);
  });
});

describe("referenceNames", () => {
  it("lists the names from a combined block", () => {
    const c = combineReferences([referenceFromText("SKILL.md", SKILL)!, referenceFromPaste("my note")!]);
    expect(referenceNames(c.text)).toEqual(["giving-feedback", "my note"]);
    expect(referenceNames("just some pasted text")).toEqual([]);
  });
});

describe("helpers", () => {
  it("clips at a line break when it can", () => {
    expect(clip("aaaa\nbbbb\ncccc", 12)).toBe("aaaa\nbbbb");
  });
  it("labels sizes", () => {
    expect(sizeLabel("one two three")).toBe("3 words");
    expect(sizeLabel("w ".repeat(1500))).toBe("1.5k words");
  });
});
