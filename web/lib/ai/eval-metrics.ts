// Scoring for the provider test script (scripts/eval-ai.ts). Pure, so it is tested.

export type EvalRow = {
  topic: string;
  durationSec: number;
  ideasOk: boolean; // three usable ideas
  planOk: boolean; // a lesson came back at all
  calls: number; // AI calls used for ideas + outline
  seconds: number;
  repaired: boolean; // the first outline broke a rule, so a fix was requested
  firstProblems: number; // rule breaks in the first outline
  finalProblems: number; // rule breaks after repair and trimming
  wordsOffPct: number; // how far the voiceover total is from the target, in percent
  placeholders: number; // slides containing stand-in text
  designs: number; // different slide designs used
  error?: string;
};

export type Summary = {
  n: number;
  planOk: number; // percent
  ideasOk: number;
  firstTryClean: number; // outline right with no repair
  finalClean: number; // outline right after repair and trimming
  repairRate: number;
  avgCalls: number;
  avgSeconds: number;
  avgWordsOffPct: number;
  placeholderSlides: number;
  avgDesigns: number;
  errors: string[];
  verdict: "PASS" | "MARGINAL" | "FAIL";
};

const pct = (count: number, n: number) => (n ? Math.round((count / n) * 100) : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round1 = (x: number) => Math.round(x * 10) / 10;

export function summarize(rows: EvalRow[]): Summary {
  const n = rows.length;
  const done = rows.filter((r) => r.planOk);
  const summary: Omit<Summary, "verdict"> = {
    n,
    planOk: pct(done.length, n),
    ideasOk: pct(rows.filter((r) => r.ideasOk).length, n),
    firstTryClean: pct(done.filter((r) => r.firstProblems === 0).length, n),
    finalClean: pct(done.filter((r) => r.finalProblems === 0).length, n),
    repairRate: pct(done.filter((r) => r.repaired).length, n),
    avgCalls: round1(avg(rows.map((r) => r.calls))),
    avgSeconds: round1(avg(rows.map((r) => r.seconds))),
    avgWordsOffPct: round1(avg(done.map((r) => r.wordsOffPct))),
    placeholderSlides: done.reduce((a, r) => a + r.placeholders, 0),
    avgDesigns: round1(avg(done.map((r) => r.designs))),
    errors: rows.filter((r) => r.error).map((r) => `${r.topic}: ${r.error}`),
  };
  // PASS = safe to use. MARGINAL = usable with the repair layer, but expect occasional "try again". FAIL = not good enough.
  const verdict: Summary["verdict"] =
    n > 0 && summary.planOk === 100 && summary.finalClean >= 90 && summary.avgWordsOffPct <= 15 && summary.placeholderSlides === 0 ? "PASS"
    : summary.planOk >= 80 && summary.finalClean >= 70 ? "MARGINAL"
    : "FAIL";
  return { ...summary, verdict };
}

export function formatSummary(label: string, s: Summary): string {
  return [
    `Provider: ${label}`,
    `Topics tested:            ${s.n}`,
    `Verdict:                  ${s.verdict}`,
    ``,
    `Ideas came back right:    ${s.ideasOk}%`,
    `Outline came back:        ${s.planOk}%`,
    `Right on the first try:   ${s.firstTryClean}%`,
    `Right after repair:       ${s.finalClean}%   (this is what you would see)`,
    `Needed a repair:          ${s.repairRate}%`,
    `Voiceover length error:   ${s.avgWordsOffPct}% off target on average`,
    `Stand-in text slides:     ${s.placeholderSlides}`,
    `Slide designs per lesson: ${s.avgDesigns} on average`,
    `AI calls per topic:       ${s.avgCalls}`,
    `Seconds per topic:        ${s.avgSeconds}`,
    ...(s.errors.length ? [``, `Errors:`, ...s.errors.map((e) => `  - ${e}`)] : []),
  ].join("\n");
}
