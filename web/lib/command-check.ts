// "Is that command real?" A how-to lesson is worthless if it tells someone to run a command or open a file that doesn't exist.
// The quote check (grounding.ts) proves a slide says what a reference says; this one is stricter about exact names: every slash
// command, file name, path and plugin@marketplace id in the slides and the script must appear in the sources the author gave.
// It is plain text matching, so it costs nothing and cannot be talked round by the AI.

type Card = { title?: string; body?: string; items?: string[] };
type Slide = { heading?: string; subtitle?: string; note?: string; caption?: string; points?: string[]; narration?: string; cards?: Card[] };

const FILE_EXT = "md|markdown|json|ya?ml|toml|py|js|mjs|ts|tsx|sh|txt|zip";

/** The exact names in a piece of text that someone could type or open: /commands, files, ~/paths and name@marketplace ids. */
export function namedThings(text: string): string[] {
  const found = new Set<string>();
  const add = (s: string) => found.add(s.replace(/[.,;:!?)]+$/, ""));
  for (const m of text.matchAll(/(?<![\w/:.@~-])\/[a-z][a-z0-9-]*(?::[a-z0-9-]+)?(?![\w/])/gi)) add(m[0]);
  for (const m of text.matchAll(/(?<![\w@/-])(?:~|\.)?\/?(?:[\w.-]+\/)+[\w.-]+/g)) {
    if (/^[\w.-]+\/[\w.-]+$/.test(m[0]) && !/\.\w+$/.test(m[0]) && !m[0].startsWith("~")) continue; // "and/or", "owner/repo": not a path
    if (/^https?:/i.test(m[0])) continue;
    add(m[0]);
  }
  for (const m of text.matchAll(new RegExp(`(?<![\\w@/-])[\\w-]+(?:\\.[\\w-]+)*\\.(?:${FILE_EXT})\\b`, "gi"))) add(m[0]);
  for (const m of text.matchAll(/(?<![\w.])[a-z0-9][\w-]*@[a-z0-9][\w-]*(?![\w.-]*\.[a-z]{2,}\b)/gi)) add(m[0]);
  return [...found];
}

const norm = (s: string) => s.toLowerCase();

/** Names used on the slides that appear nowhere in the sources (or the author's own words). Empty when there is nothing to check against. */
export function unverifiedNames(slideText: string, sources: string): string[] {
  const haystack = norm(sources);
  return namedThings(slideText).filter((n) => !haystack.includes(norm(n)));
}

const textOf = (s: Slide) => [s.heading, s.subtitle, s.note, s.caption, ...(s.points ?? []), s.narration, ...(s.cards ?? []).flatMap((c) => [c.title, c.body, ...(c.items ?? [])])].filter(Boolean).join("\n");

/** One note per slide that names a command, file or path the sources never mention. Says nothing when the author gave no sources. */
export function checkNamedThings(slides: Slide[], sources: string): string[] {
  if (!sources.trim()) return [];
  const notes: string[] = [];
  slides.forEach((s, i) => {
    const bad = unverifiedNames(textOf(s), sources);
    if (bad.length) notes.push(`Slide ${i + 1} names ${bad.slice(0, 4).map((b) => `“${b}”`).join(", ")}, which isn't in your references. A viewer will try to type it: check it is real, or take it out.`);
  });
  return notes;
}
