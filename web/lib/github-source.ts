// "Add from GitHub": reads a public skill or plugin repository so the lesson is written from the real files (README, SKILL.md,
// plugin.json, marketplace.json, commands) instead of from what the AI remembers. The pure parts (reading the address, choosing
// files, writing the facts sheet) are here and tested. The network part is `fetchGithubSource`, which takes `fetch` as an argument.
import { clip, MAX_PER_REFERENCE, parseFrontMatter, referenceFromText, type Reference } from "@/lib/references";

export type RepoAddress = { owner: string; repo: string; ref?: string; path: string };

const NAME = /^[A-Za-z0-9_.-]+$/;

/** Reads "owner/repo", "github.com/owner/repo" or a /tree/<branch>/<folder> link. Anything else (other sites included) is refused. */
export function parseGithubAddress(input: string): RepoAddress | null {
  let t = input.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  if (!t) return null;
  if (/^(?:https?:\/\/)?(?:www\.)?github\.com\//i.test(t)) t = t.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "");
  else if (/^[a-z]+:\/\//i.test(t) || t.includes(".") && t.split("/")[0].includes(".")) return null; // some other site
  const parts = t.split(/[?#]/)[0].split("/").filter(Boolean);
  if (parts.length < 2 || !NAME.test(parts[0]) || !NAME.test(parts[1])) return null;
  const [owner, repo, kind, ref, ...rest] = parts;
  if (kind === "tree" || kind === "blob") {
    if (!ref || !NAME.test(ref)) return null;
    let path = rest.join("/");
    if (kind === "blob") path = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (rest.some((p) => p === "..")) return null;
    return { owner, repo, ref, path };
  }
  if (kind && parts.length > 2) return null;
  return { owner, repo, path: "" };
}

export type TreeEntry = { path: string; type: "blob" | "tree"; size?: number };

const inFolder = (p: string, folder: string) => !folder || p === folder || p.startsWith(`${folder}/`);
const hidden = (p: string) => p.split("/").some((s) => (s.startsWith(".") && s !== ".claude-plugin" && s !== ".claude") || s === "node_modules");

/** Which files to read, most useful first: README, plugin and marketplace files, every SKILL.md, then commands and agents. */
export function chooseFiles(tree: TreeEntry[], folder = ""): string[] {
  const files = tree.filter((e) => e.type === "blob" && (e.size ?? 0) <= 200 * 1024 && !hidden(e.path));
  const has = (p: string) => files.find((f) => f.path === p)?.path;
  const base = (p: string) => p.split("/").pop() ?? p;
  const scoped = files.filter((f) => inFolder(f.path, folder));
  const join = (name: string) => (folder ? `${folder}/${name}` : name);
  const picked: string[] = [];
  const add = (p?: string) => { if (p && !picked.includes(p)) picked.push(p); };
  // The folder's own README first, then the repository's.
  add(scoped.find((f) => /^readme(\.md|\.markdown)?$/i.test(base(f.path)) && f.path.split("/").length === (folder ? folder.split("/").length + 1 : 1))?.path);
  add(files.find((f) => /^readme(\.md|\.markdown)?$/i.test(f.path))?.path);
  add(has(join(".claude-plugin/plugin.json")));
  add(has(".claude-plugin/marketplace.json"));
  add(has(join("plugin.json")));
  scoped.filter((f) => /^skill\.md$/i.test(base(f.path))).slice(0, 8).forEach((f) => add(f.path));
  scoped.filter((f) => /(^|\/)commands\/[^/]+\.md$/.test(f.path)).slice(0, 8).forEach((f) => add(f.path));
  scoped.filter((f) => /(^|\/)agents\/[^/]+\.md$/.test(f.path)).slice(0, 3).forEach((f) => add(f.path));
  scoped.filter((f) => /(^|\/)hooks\/hooks\.json$/.test(f.path)).slice(0, 1).forEach((f) => add(f.path));
  scoped.filter((f) => /(^|\/)\.mcp\.json$/.test(f.path)).slice(0, 1).forEach((f) => add(f.path));
  return picked.slice(0, 24);
}

const parseJson = (t: string | undefined): Record<string, unknown> | null => {
  try { const v = t ? JSON.parse(t) : null; return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null; } catch { return null; }
};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The fenced code blocks under README headings about installing or using the thing, copied exactly. */
export function installBlocks(readme: string): string[] {
  const out: string[] = [];
  const lines = readme.replace(/\r\n?/g, "\n").split("\n");
  let relevant = false, inCode = false, block: string[] = [];
  for (const line of lines) {
    if (!inCode && /^#{1,4}\s/.test(line)) relevant = /install|setup|set up|getting started|get started|quick ?start|usage|use it|how to use|add the/i.test(line);
    if (/^\s*```/.test(line)) {
      // Blocks under install or usage headings, and any block that starts with a slash command, wherever it sits.
      if (inCode) { if ((relevant || /^\s*\/[a-z]/i.test(block[0] ?? "")) && block.length) out.push(block.join("\n").trim()); block = []; }
      inCode = !inCode;
      continue;
    }
    if (inCode) block.push(line);
  }
  return out.filter(Boolean).slice(0, 6);
}

export type RepoFile = { path: string; text: string };

/**
 * One short note of checked facts: what the repo is, how to install it, and what is in it. The first block copies the README
 * exactly. The second is derived from the file layout and is labelled as such, so the writer and the author can tell the two apart.
 */
export function buildFacts(addr: RepoAddress, ref: string, files: RepoFile[], tree: TreeEntry[]): string {
  const get = (p: string) => files.find((f) => f.path === p)?.text;
  const folder = addr.path;
  const plugin = parseJson(get(folder ? `${folder}/.claude-plugin/plugin.json` : ".claude-plugin/plugin.json"));
  const market = parseJson(get(".claude-plugin/marketplace.json"));
  const readme = files.find((f) => /(^|\/)readme(\.md|\.markdown)?$/i.test(f.path))?.text ?? "";
  const skills = files.filter((f) => /(^|\/)skill\.md$/i.test(f.path)).map((f) => {
    const r = referenceFromText(f.path, f.text, f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "");
    // The full description, not the shortened one a reference chip shows.
    return r ? { name: r.name, detail: (parseFrontMatter(f.text).meta.description ?? "").slice(0, 400), path: f.path } : null;
  }).filter((s): s is { name: string; detail: string; path: string } => !!s);
  const commands = files.filter((f) => /(^|\/)commands\/[^/]+\.md$/.test(f.path)).map((f) => ({ file: f.path.split("/").pop()!.replace(/\.md$/, ""), path: f.path }));

  const pluginName = str(plugin?.name);
  const marketName = str(market?.name);
  const listed = Array.isArray(market?.plugins) ? (market!.plugins as Record<string, unknown>[]) : [];
  const entry = listed.find((p) => pluginName && str(p.name) === pluginName) ?? (folder ? listed.find((p) => str(p.source).replace(/^\.\//, "") === folder) : undefined);
  // A plugin has its own plugin.json (or a marketplace entry that points at this folder). A repo that only lists plugins is a
  // marketplace. One SKILL.md and nothing else is a lone skill. Anything else we don't claim to know.
  const isPlugin = !!plugin || !!entry;
  const isMarketplace = !isPlugin && !folder && listed.length > 0;
  const name = pluginName || str(entry?.name) || (isMarketplace ? marketName : "") || (skills.length === 1 ? skills[0].name : "") || addr.repo;
  const kind = isPlugin ? "Claude Code plugin" : isMarketplace ? "Claude Code plugin marketplace" : skills.length ? "skill" : "repository";
  const description = str(plugin?.description) || str(entry?.description) || (skills.length === 1 ? skills[0].detail : "") || "";

  const L: string[] = [];
  L.push(`Facts read from https://github.com/${addr.owner}/${addr.repo}${folder ? `/tree/${ref}/${folder}` : ""} (branch ${ref}). Everything below is in the repository's files.`);
  L.push(`Name: ${name}`);
  L.push(`Kind: ${kind}`);
  if (description) L.push(`What it says it does: ${description}`);
  if (marketName) L.push(`Marketplace name (marketplace.json): ${marketName}`);
  if (plugin && str(plugin.version)) L.push(`Version: ${str(plugin.version)}`);

  const blocks = installBlocks(readme);
  if (blocks.length) {
    L.push("", "Install and usage commands copied from the README, exactly as written:");
    blocks.forEach((b) => L.push("```", b, "```"));
  } else L.push("", "The README has no install or usage commands. Do not make any up; say so in \"assumptions\".");

  const derived: string[] = [];
  if (marketName && isPlugin && (pluginName || entry)) {
    const p = pluginName || str(entry?.name);
    derived.push(`/plugin marketplace add ${addr.owner}/${addr.repo}`, `/plugin install ${p}@${marketName}`);
  } else if (marketName && isMarketplace) {
    derived.push(`/plugin marketplace add ${addr.owner}/${addr.repo}`);
    listed.slice(0, 10).forEach((p) => str(p.name) && derived.push(`/plugin install ${str(p.name)}@${marketName}`));
  }
  if (!isPlugin && !isMarketplace && skills.length) {
    derived.push(`Copy the skill folder (the one holding SKILL.md) into ~/.claude/skills/<skill-name>/ for yourself, or .claude/skills/<skill-name>/ for one project.`);
  }
  if (derived.length) {
    L.push("", "Standard Claude Code way to install this, worked out from the file layout (not written in the README; tell the viewer to check it works):");
    derived.forEach((d) => L.push(d));
  }

  if (skills.length) {
    L.push("", "Skills in it (each has a SKILL.md):");
    skills.forEach((s) => L.push(`- ${s.name}${s.detail ? `: ${s.detail}` : ""} (${s.path})`));
  }
  if (commands.length) {
    L.push("", "Commands in it (files in a commands folder):");
    commands.forEach((c) => L.push(`- ${c.file} (${c.path})`));
  }
  const top = [...new Set(tree.filter((e) => e.type === "blob" && inFolder(e.path, folder) && !hidden(e.path)).map((e) => {
    const rel = folder ? e.path.slice(folder.length + 1) : e.path;
    return rel.includes("/") ? `${rel.split("/")[0]}/` : rel;
  }))].filter(Boolean).slice(0, 25);
  if (top.length) L.push("", `Top-level contents: ${top.join(", ")}`);
  return L.join("\n");
}

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export class GithubError extends Error {}

/** Reads the repository and returns a facts note followed by the files, as references the lesson can be written from. */
export async function fetchGithubSource(input: string, doFetch: FetchLike, token?: string): Promise<{ refs: Reference[]; name: string }> {
  const addr = parseGithubAddress(input);
  if (!addr) throw new GithubError("That isn't a GitHub address. Use a link like github.com/owner/repo or just owner/repo.");
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "lesson-studio", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const api = async (path: string) => {
    const res = await doFetch(`https://api.github.com/repos/${addr.owner}/${addr.repo}${path}`, { headers });
    if (res.status === 404) throw new GithubError("I couldn't find that repository. It has to be public, and the name spelled exactly.");
    if (res.status === 403 || res.status === 429) throw new GithubError("GitHub is limiting requests right now. Try again in a few minutes, or upload the files instead.");
    if (!res.ok) throw new GithubError(`GitHub answered with an error (${res.status}). Try again, or upload the files instead.`);
    return res.json();
  };
  const ref = addr.ref ?? str(((await api("")) as { default_branch?: unknown }).default_branch);
  if (!ref) throw new GithubError("I couldn't tell which branch to read.");
  const treeRes = (await api(`/git/trees/${encodeURIComponent(ref)}?recursive=1`)) as { tree?: { path: string; type: string; size?: number }[] };
  const tree: TreeEntry[] = (treeRes.tree ?? []).filter((e) => e.type === "blob" || e.type === "tree").map((e) => ({ path: e.path, type: e.type as "blob" | "tree", size: e.size }));
  if (addr.path && !tree.some((e) => inFolder(e.path, addr.path))) throw new GithubError("That folder isn't in the repository.");

  const paths = chooseFiles(tree, addr.path);
  if (!paths.length) throw new GithubError("I found no README, SKILL.md or plugin files there to read.");
  const files: RepoFile[] = [];
  await Promise.all(paths.map(async (p) => {
    const res = await doFetch(`https://raw.githubusercontent.com/${addr.owner}/${addr.repo}/${encodeURIComponent(ref)}/${p.split("/").map(encodeURIComponent).join("/")}`, { headers: { "User-Agent": "lesson-studio" } });
    if (res.ok) files.push({ path: p, text: await res.text() });
  }));
  files.sort((a, b) => paths.indexOf(a.path) - paths.indexOf(b.path));
  if (!files.length) throw new GithubError("I couldn't read the files from GitHub. Try again, or upload them instead.");

  const facts = buildFacts(addr, ref, files, tree);
  const label = `${addr.owner}/${addr.repo}${addr.path ? `/${addr.path}` : ""}`;
  const refs: Reference[] = [{ id: `gh-facts-${label}`, kind: "note", name: `Facts: ${label}`, text: facts }];
  for (const f of files) {
    // For one folder of a bigger repo, the marketplace file is only background and is large: the facts note already carries what matters from it.
    if (addr.path && /marketplace\.json$/.test(f.path)) continue;
    if (/\.md(own)?$/i.test(f.path)) {
      const r = referenceFromText(f.path, f.text, /skill\.md$/i.test(f.path) && f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "");
      if (r) refs.push({ ...r, id: `gh-${label}-${f.path}`, name: /readme/i.test(f.path) ? `README (${f.path.includes("/") ? label : `${addr.owner}/${addr.repo} root`})` : r.name });
    } else if (f.text.trim()) {
      refs.push({ id: `gh-${label}-${f.path}`, kind: "file", name: f.path, text: clip(f.text.trim(), MAX_PER_REFERENCE) });
    }
  }
  return { refs, name: label };
}
