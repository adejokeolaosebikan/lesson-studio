import { describe, expect, it } from "vitest";
import { buildFacts, chooseFiles, fetchGithubSource, GithubError, installBlocks, parseGithubAddress, type FetchLike, type TreeEntry } from "@/lib/github-source";

describe("parseGithubAddress", () => {
  it("reads the usual forms", () => {
    expect(parseGithubAddress("acme/tools")).toEqual({ owner: "acme", repo: "tools", path: "" });
    expect(parseGithubAddress("https://github.com/acme/tools.git")).toEqual({ owner: "acme", repo: "tools", path: "" });
    expect(parseGithubAddress("github.com/acme/tools/tree/main/plugins/debrief")).toEqual({ owner: "acme", repo: "tools", ref: "main", path: "plugins/debrief" });
    expect(parseGithubAddress("https://github.com/acme/tools/blob/main/plugins/x/SKILL.md")).toEqual({ owner: "acme", repo: "tools", ref: "main", path: "plugins/x" });
  });
  it("refuses other sites and odd input", () => {
    expect(parseGithubAddress("https://evil.example/acme/tools")).toBeNull();
    expect(parseGithubAddress("gitlab.com/acme/tools")).toBeNull();
    expect(parseGithubAddress("acme")).toBeNull();
    expect(parseGithubAddress("")).toBeNull();
    expect(parseGithubAddress("github.com/acme/tools/tree/main/../x")).toBeNull();
    expect(parseGithubAddress("github.com/acme/tools/issues/4")).toBeNull();
  });
});

const tree: TreeEntry[] = [
  "README.md", ".claude-plugin/plugin.json", ".claude-plugin/marketplace.json", "skills/debrief/SKILL.md", "skills/brief/SKILL.md",
  "commands/debrief.md", ".github/workflows/ci.yml", "node_modules/x/README.md", "LICENSE",
].map((path) => ({ path, type: "blob" as const, size: 100 }));

describe("chooseFiles", () => {
  it("picks the README, plugin files, skills and commands and skips hidden and junk files", () => {
    const got = chooseFiles(tree);
    expect(got.slice(0, 3)).toEqual(["README.md", ".claude-plugin/plugin.json", ".claude-plugin/marketplace.json"]);
    expect(got).toContain("skills/debrief/SKILL.md");
    expect(got).toContain("commands/debrief.md");
    expect(got).not.toContain(".github/workflows/ci.yml");
    expect(got).not.toContain("node_modules/x/README.md");
    expect(got).not.toContain("LICENSE");
  });
  it("skips big files", () => {
    expect(chooseFiles([{ path: "README.md", type: "blob", size: 900_000 }])).toEqual([]);
  });
});

describe("installBlocks", () => {
  it("copies code blocks under install and usage headings only", () => {
    const md = "# Tool\n```\nnot this\n```\n## Install\n```bash\n/plugin marketplace add acme/tools\n```\n## License\n```\nMIT\n```\n### Usage\n```\n/debrief my latest transcript\n```";
    expect(installBlocks(md)).toEqual(["/plugin marketplace add acme/tools", "/debrief my latest transcript"]);
  });
});

const files = [
  { path: "README.md", text: "# Meeting Intelligence\n## Install\n```\n/plugin marketplace add acme/tools\n/plugin install meeting-intelligence@acme-tools\n```" },
  { path: ".claude-plugin/plugin.json", text: JSON.stringify({ name: "meeting-intelligence", description: "Debrief meetings", version: "1.2.0" }) },
  { path: ".claude-plugin/marketplace.json", text: JSON.stringify({ name: "acme-tools", plugins: [{ name: "meeting-intelligence", source: "./" }] }) },
  { path: "skills/debrief/SKILL.md", text: "---\nname: debrief\ndescription: Debrief a transcript\n---\nBody" },
  { path: "commands/debrief.md", text: "Run a debrief" },
];

describe("buildFacts", () => {
  const facts = buildFacts({ owner: "acme", repo: "tools", path: "" }, "main", files, tree);
  it("names the plugin, copies README commands exactly and lists skills and commands", () => {
    expect(facts).toContain("Name: meeting-intelligence");
    expect(facts).toContain("Kind: Claude Code plugin");
    expect(facts).toContain("/plugin install meeting-intelligence@acme-tools");
    expect(facts).toContain("- debrief: Debrief a transcript (skills/debrief/SKILL.md)");
    expect(facts).toContain("- debrief (commands/debrief.md)");
  });
  it("labels commands worked out from the layout as derived", () => {
    expect(facts).toContain("worked out from the file layout");
  });
  it("never invents install commands when the README has none and there is no marketplace", () => {
    const f = buildFacts({ owner: "a", repo: "b", path: "" }, "main", [{ path: "README.md", text: "# b\nhello" }], [{ path: "README.md", type: "blob" }]);
    expect(f).toContain("Do not make any up");
    expect(f).not.toContain("/plugin install");
  });
  it("describes a lone skill repository with the skills-folder way to install", () => {
    const f = buildFacts({ owner: "a", repo: "b", path: "" }, "main", [{ path: "SKILL.md", text: "---\nname: tidy\ndescription: Tidy notes\n---\nx" }], [{ path: "SKILL.md", type: "blob" }]);
    expect(f).toContain("Name: tidy");
    expect(f).toContain("Kind: skill");
    expect(f).toContain("~/.claude/skills/");
  });
});

function fakeFetch(map: Record<string, unknown>): FetchLike {
  return async (url) => {
    const key = Object.keys(map).find((k) => url.endsWith(k));
    if (!key) return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    const v = map[key];
    return { ok: true, status: 200, json: async () => v, text: async () => String(v) };
  };
}

describe("fetchGithubSource", () => {
  const tr = { tree: tree.map((e) => ({ path: e.path, type: "blob", size: 100 })) };
  const map: Record<string, unknown> = {
    "/repos/acme/tools": { default_branch: "main" },
    "/git/trees/main?recursive=1": tr,
    ...Object.fromEntries(files.map((f) => [`/main/${f.path}`, f.text])),
  };
  it("returns a facts note first, then the files as references", async () => {
    const { refs, name } = await fetchGithubSource("acme/tools", fakeFetch(map));
    expect(name).toBe("acme/tools");
    expect(refs[0].kind).toBe("note");
    expect(refs[0].text).toContain("meeting-intelligence");
    expect(refs.some((r) => r.kind === "skill" && r.name === "debrief")).toBe(true);
    expect(refs.some((r) => r.name === ".claude-plugin/plugin.json")).toBe(true);
  });
  it("explains a missing repository in plain words", async () => {
    await expect(fetchGithubSource("acme/nope", fakeFetch({}))).rejects.toBeInstanceOf(GithubError);
    await expect(fetchGithubSource("https://example.com/a/b", fakeFetch({}))).rejects.toThrow("isn't a GitHub address");
  });
});

describe("buildFacts on real-world layouts", () => {
  const skillMd = { path: "skills/pdf/SKILL.md", text: `---\nname: pdf\ndescription: ${"Work with PDF files. ".repeat(20).trim()}\n---\nbody` };
  const market = { path: ".claude-plugin/marketplace.json", text: JSON.stringify({ name: "agent-skills", plugins: [{ name: "doc-skills", source: "./" }, { name: "other", source: "./other" }] }) };
  const t = (...p: string[]): TreeEntry[] => p.map((path) => ({ path, type: "blob" as const }));
  it("calls one skill inside a monorepo a skill, named after the skill, with its full description", () => {
    const f = buildFacts({ owner: "a", repo: "skills", path: "skills/pdf" }, "main", [market, skillMd], t(".claude-plugin/marketplace.json", "skills/pdf/SKILL.md"));
    expect(f).toContain("Name: pdf");
    expect(f).toContain("Kind: skill");
    expect(f).toContain(skillMd.text.split("description: ")[1].split("\n")[0].slice(0, 300));
    expect(f).not.toContain("/plugin install");
  });
  it("calls a repo that only lists plugins a marketplace and gives the add command", () => {
    const f = buildFacts({ owner: "a", repo: "skills", path: "" }, "main", [market], t(".claude-plugin/marketplace.json"));
    expect(f).toContain("Kind: Claude Code plugin marketplace");
    expect(f).toContain("/plugin marketplace add a/skills");
    expect(f).toContain("/plugin install doc-skills@agent-skills");
  });
  it("does not call a commands-only repo a plugin, and lists top-level contents once", () => {
    const f = buildFacts({ owner: "a", repo: "cc", path: "" }, "main", [{ path: ".claude/commands/x.md", text: "x" }], [{ path: "scripts", type: "tree" }, { path: "scripts/a.sh", type: "blob" }, { path: "README.md", type: "blob" }]);
    expect(f).toContain("Kind: repository");
    expect(f).toContain("Top-level contents: scripts/, README.md");
  });
});

describe("installBlocks slash commands", () => {
  it("copies a slash-command block even under a heading that is not about installing", () => {
    const md = "# Plugin\n### `/commit`\nCreates a commit.\n```bash\n/commit\n```\n### Notes\n```\nplain output\n```";
    expect(installBlocks(md)).toEqual(["/commit"]);
  });
});
