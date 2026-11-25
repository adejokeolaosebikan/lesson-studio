// Pure helpers for the Slides step: showing what an AI change would alter, and safe reordering.
import type { Section } from "@/lib/ai/prompts";

export type Change = { key: string; label: string; before: string; after: string };

const lines = (a: string[] | undefined) => (a ?? []).join("\n");

/** The fields that differ between a slide and its proposed revision, in reading order. Empty when nothing changed. */
export function diffSections(before: Section, after: Section): Change[] {
  const out: Change[] = [];
  const add = (key: string, label: string, b: string, a: string) => {
    if (b.trim() !== a.trim()) out.push({ key, label, before: b || "(empty)", after: a || "(empty)" });
  };
  add("design", "Slide design", before.design, after.design);
  add("heading", "Slide title", before.heading, after.heading);
  add("subtitle", "Subtitle", before.subtitle ?? "", after.subtitle ?? "");
  add("points", "On the slide", lines(before.points), lines(after.points));

  const n = Math.max(before.cards?.length ?? 0, after.cards?.length ?? 0);
  for (let i = 0; i < n; i++) {
    const b = before.cards?.[i], a = after.cards?.[i];
    if (!b || !a) {
      out.push({ key: `cards.${i}`, label: `Card ${i + 1}`, before: b ? [b.title, b.body, lines(b.items)].filter(Boolean).join(" · ") : "(none)", after: a ? [a.title, a.body, lines(a.items)].filter(Boolean).join(" · ") : "(removed)" });
      continue;
    }
    add(`cards.${i}.title`, `Card ${i + 1} title`, b.title ?? "", a.title ?? "");
    add(`cards.${i}.body`, `Card ${i + 1} text`, b.body ?? "", a.body ?? "");
    add(`cards.${i}.items`, `Card ${i + 1} items`, lines(b.items), lines(a.items));
  }
  add("note", "Tip", before.note ?? "", after.note ?? "");
  add("narration", "Voiceover", before.narration, after.narration);
  return out;
}

/** Move slide `from` to position `to` (both clamped). Returns a new array. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return list;
  const target = Math.max(0, Math.min(list.length - 1, to));
  if (target === from) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

/**
 * Accept a revision the AI proposed, but never let it break the slide: keep the title and voiceover if the AI
 * left them blank, and keep the original design if the AI named one that doesn't exist.
 */
export function applyRevision(original: Section, revised: Section): Section {
  return {
    ...revised,
    design: revised.design || original.design,
    heading: revised.heading.trim() ? revised.heading : original.heading,
    narration: revised.narration.trim() ? revised.narration : original.narration,
  };
}
