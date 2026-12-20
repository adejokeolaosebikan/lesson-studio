import type { Card } from "./designs";

// One vocabulary for the outline writer, Tweaks, preview and exported scene metadata.
export const stories = {
  table: ["Data table", "Trace two or three rows in one field. Put the two exact headers in subtitle separated by |. Use row keys as titles and literal cells as bodies."],
  bars: ["Bar comparison", "Compare quantities in one unit."],
  trend: ["Trend line", "Trace values at equally spaced times in source order."],
  share: ["Parts of a whole", "Show positive percentages of one whole totaling 100%."],
  gauge: ["Progress meters", "Show independent percentages from 0% to 100%."],
  waterfall: ["Running balance", "Accumulate signed changes in one unit starting at zero."],
  timeline: ["Milestones", "Place named events in chronological order, without scaling intervals."],
  process: ["Process flow", "Connect ordered actions from start to finish."],
  cycle: ["Repeating cycle", "Return from the final stage to the first."],
  stack: ["Layer build", "Build layers from the foundation up."],
  decision: ["Decision paths", "Put a condition in each title and the resulting action in its body."],
  checklist: ["Checklist", "Tick off independent checks in order."],
  compare: ["Side by side", "Contrast exactly two named alternatives."],
  terminal: ["Code trace", "Show successive lines of code or commands verbatim. Give each line a short title."],
  equation: ["Worked solution", "Show successive calculations with the operation as title and expression as body."],
  recall: ["Question reveal", "Use two cards for a question and its answer. Allow time to think."],
  dialogue: ["Conversation", "Use the speaker as title and their words as body, alternating two people."],
  spotlight: ["Guided reading", "Highlight successive quoted passages with a short label for each."],
} as const;

export type Story = keyof typeof stories;
export function isStory(value: unknown): value is Story {
  return typeof value === "string" && Object.hasOwn(stories, value);
}

export const chartKinds = ["bars", "trend", "share", "gauge", "waterfall"] as const;
export type Chart = typeof chartKinds[number];
export function isChart(kind: Story): kind is Chart {
  return chartKinds.some(k => k === kind);
}

// Reject ambiguous OCR, grouping separators, exponents and mixed units. Never
// infer a percentage, add a missing value, convert units or silently round a label.
export function series(kind: Chart, cards: Card[]) {
  const values: number[] = [];
  let unit: string | undefined;
  for (const { body } of cards) {
    const match = /^([+−-]?\d{1,9}(?:\.\d{1,4})?)\s*(%|[\p{L}°]+)?$/u.exec(body?.trim() ?? "");
    if (!match) return null;
    const suffix = match[2] ?? "";
    if (/^[OoI]+$/.test(suffix)) return null;
    if (unit !== undefined && suffix !== unit) return null;
    unit = suffix;
    const value = Number(match[1].replace("−", "-"));
    if ((kind === "share" || kind === "gauge") && (unit !== "%" || value < 0 || value > 100)) return null;
    if (kind === "share" && !value) return null;
    values.push(value);
  }
  if (kind === "share" && Math.abs(values.reduce((a,b) => a+b, 0) - 100) > 1e-8) return null;
  return values;
}

export function supportsStory(kind: Story, cards: Card[]) {
  if (cards.length < 2 || cards.length > 5 || cards.some(c => !c.body?.trim())) return false;
  const labels = cards.map(c => c.title?.trim() ?? "");
  if (kind === "process" || kind === "checklist") return true;
  if (labels.some(t => !t)) return false;
  if (isChart(kind)) return new Set(labels).size === cards.length && !!series(kind, cards);
  switch (kind) {
    case "table": return cards.length <= 3 && new Set(labels).size === cards.length;
    case "compare": case "recall": return cards.length === 2;
    case "dialogue": return labels[0] !== labels[1] && labels.every((t,i) => t === labels[i%2]);
    case "decision": return new Set(labels).size === cards.length;
    default: return true;
  }
}

// Keep ambiguous semantic choices with the writer or editor. In particular,
// percentages need not form a whole, and a list of steps need not repeat.
export function inferStory(cards: Card[]): Story | undefined {
  const titles = cards.map(c => c.title?.trim().toLowerCase());
  if (cards.length === 2 && titles[0] === "question" && titles[1] === "answer") return "recall";
  if (titles.every(t => t && /^(?:19|20)\d\d$/.test(t)) &&
      titles.every((t,i) => !i || Number(t) > Number(titles[i-1]))) return "timeline";
  if (supportsStory("bars", cards)) return "bars";
}
