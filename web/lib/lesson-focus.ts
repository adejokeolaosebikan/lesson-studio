// What a lesson is about when the author gave a skill or plugin: the writer is told its real name, that the title must be a direct
// "how to install / use <name>", and that every step must be something a viewer can type or click. Plain text rules, kept out of
// prompts.ts so the prompt file stays easy to read and merge.

export type Subject = { name: string; kind: "plugin" | "skill" | "repository" } | null;

/** The skill or plugin the references are about: from the GitHub facts note if there is one, else from an uploaded SKILL.md. */
export function subjectOf(sources?: string): Subject {
  // A submitted form turns every line break into \r\n, so read the text the way the browser sent it, not as typed.
  const s = (sources ?? "").replace(/\r\n?/g, "\n");
  const facts = s.match(/^Name: (.+)\nKind: (Claude Code plugin marketplace|Claude Code plugin|skill|repository)$/m);
  if (facts) return { name: facts[1].trim(), kind: facts[2] === "skill" ? "skill" : facts[2] === "repository" ? "repository" : "plugin" };
  const skill = s.match(/^\[Skill: (.+)\]$/m);
  return skill ? { name: skill[1].trim(), kind: "skill" } : null;
}

const BANNED = `Never use hype or vague words in a title: Mastering, Unlock, Supercharge, Ultimate, Guide to, Introduction to, Boost, Level up, Magic.`;

/** Title rules for the "propose 3 lessons" step. Empty when the references name no skill or plugin. */
export function titleRulesForIdeas(sources?: string): string {
  const sub = subjectOf(sources);
  if (!sub) return "";
  return `The references are about the ${sub.kind} "${sub.name}". EVERY title must contain the exact text "${sub.name}" and be direct: "How to install ${sub.name}", "Use ${sub.name} to <the one task it does>", "Fix <problem> with ${sub.name}". A title without that exact text is wrong, even if it is accurate. Write them the way a builder would search for them. If the idea doesn't say otherwise, at least one of the three is about installing it and the others about using it. ${BANNED}\n`;
}

/** Rules for the outline step: a real name in the title and cards a viewer can follow command by command. */
export function lessonFocusRules(sources?: string): string {
  const sub = subjectOf(sources);
  if (!sub) return "";
  return `
This is a how-to for builders about the ${sub.kind} "${sub.name}". It is not an article.
- The lesson "title" is direct and contains "${sub.name}" exactly as written (for example "How to install ${sub.name}" or "Use ${sub.name} to ..."). ${BANNED}
- Teach exactly what a builder types or clicks, in order, so they can reproduce it: install commands copied character for character from the references, the real skill, command and file names, and an example request to try with what comes back.
- Show a command as a card item or step on its own, copied exactly from the references (for example the "Install and usage commands copied from the README" block). Never paraphrase a command, shorten a name, or add a flag the references don't have.
- Slide headings name the step or the thing, never a generic label: "Install ${sub.name}", "Run /<command>", "What ${sub.name} returns", not "What it is" or "Why it helps".
- Pick the slide design that shows the idea: "command" for install and run steps (one exact command per card), "flow" for what goes in and what comes out, "compare" for without/with, "chat" for an example request and the reply. Use at least one of these when the lesson is about a skill or plugin, and don't use the same design on every slide.
- Prefer a name from the references over a description ("run /plugin install", not "run the install command").
- When the facts say a command was "worked out from the file layout", include it but tell the viewer to check it works.
- If the references give no install or usage command, don't make one up: list that in "assumptions".
`;
}

const same = (title: string, name: string) => title.toLowerCase().includes(name.toLowerCase());

/**
 * The AI is told to put the skill or plugin's name in every title, and sometimes doesn't ("code review" for "code-review").
 * This makes it true in code: a title that lacks the name gets it in front ("code-review: Install and run your first review").
 */
export function titleWithName(title: string, sources?: string): string {
  const sub = subjectOf(sources);
  if (!sub || !title.trim() || same(title, sub.name)) return title;
  return `${sub.name}: ${title.trim()}`;
}
