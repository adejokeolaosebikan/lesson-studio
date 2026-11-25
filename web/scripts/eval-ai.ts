/**
 * Scores an AI provider on ten different topics, using the same code the app uses (check, repair, trim).
 *
 *   npm run eval:ai                       uses AI_PROVIDER from .env.local
 *   npm run eval:ai -- --provider=groq    pick a provider for this run
 *   npm run eval:ai -- --only=3           first 3 topics only (quick, uses less of a free allowance)
 *   npm run eval:ai -- --delay=5          seconds to wait between topics (default 3), for free-tier rate limits
 *
 * It spends real AI calls (about 3 per topic), so a free provider's daily allowance is used up a little.
 * The report is saved in web/eval-results/. Read a few lessons in it yourself: the score can't judge good writing.
 */
import fs from "node:fs";
import path from "node:path";
import { AIUserError } from "../lib/ai/errors";
import { formatSummary, summarize, type EvalRow } from "../lib/ai/eval-metrics";
import { getProvider, newTrace, proposeIdeas, writePlan, type Trace } from "../lib/ai/provider";
import { isPlaceholder } from "../lib/ai/validate";
import { targetWords, words } from "../lib/timing";

const TOPICS: { idea: string; durationSec: number }[] = [
  { idea: "How new team leads can give feedback that actually lands", durationSec: 90 },
  { idea: "Git branches explained for people who have never used version control", durationSec: 120 },
  { idea: "Checking colour contrast so text is readable for everyone", durationSec: 60 },
  { idea: "Running a daily stand-up in ten minutes", durationSec: 90 },
  { idea: "Writing emails that people reply to quickly", durationSec: 60 },
  { idea: "How to spot a phishing email", durationSec: 90 },
  { idea: "Basic kitchen knife safety for beginners", durationSec: 60 },
  { idea: "Why compound interest rewards starting early", durationSec: 120 },
  { idea: "Preparing for a job interview in one evening", durationSec: 180 },
  { idea: "How photosynthesis works, for 12 year olds", durationSec: 90 },
];

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

/** Runs a step, waiting and retrying when a free service says it is busy or out of allowance for the moment. */
async function withRetry<T>(step: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await step();
    } catch (e) {
      // Free services go busy, overloaded or drop the connection for a moment: wait and try the same step again.
      const temporary = e instanceof AIUserError && /limit|busy|overloaded|couldn't reach|took too long/i.test(e.message);
      if (!temporary || attempt >= 4) throw e;
      console.log(`    service busy, waiting 30 s (try ${attempt} of 4)...`);
      await sleep(30);
    }
  }
}

async function main() {
  if (arg("provider")) process.env.AI_PROVIDER = arg("provider");
  const label = `${process.env.AI_PROVIDER ?? "mock"}${process.env.AI_MODEL ? ` / ${process.env.AI_MODEL}` : process.env.AI_PROVIDER === "anthropic" ? ` / ${process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5"}` : ""}`;
  const ai = getProvider();
  const topics = TOPICS.slice(0, Number(arg("only")) || TOPICS.length);
  const delay = Number(arg("delay") ?? 3);

  console.log(`Testing ${label} on ${topics.length} topics...\n`);
  const rows: EvalRow[] = [];
  const samples: string[] = [];

  for (const [i, t] of topics.entries()) {
    const st = { durationSec: t.durationSec, speed: "normal" as const };
    const row: EvalRow = {
      topic: t.idea, durationSec: t.durationSec, ideasOk: false, planOk: false, calls: 0, seconds: 0, repaired: false,
      firstProblems: 0, finalProblems: 0, wordsOffPct: 0, placeholders: 0, designs: 0,
    };
    const started = Date.now();
    const trace: Trace = newTrace();
    process.stdout.write(`${String(i + 1).padStart(2)}. ${t.idea.slice(0, 60)} ... `);
    try {
      const ideaTrace = newTrace();
      const ideas = await withRetry(() => proposeIdeas(ai, t.idea, [], "", ideaTrace));
      row.ideasOk = ideas.length === 3;
      row.calls += ideaTrace.calls;
      if (!ideas.length) throw new Error("no usable ideas");

      const plan = await withRetry(() => writePlan(ai, { proposal: ideas[0], idea: t.idea, settings: st }, trace));
      row.calls += trace.calls;
      if (!plan) throw new Error("no lesson came back");
      row.planOk = true;
      row.repaired = trace.repaired;
      row.firstProblems = trace.firstProblems.length;
      row.finalProblems = trace.finalProblems.length;

      const total = plan.sections.reduce((a, s) => a + words(s.narration), 0);
      const goal = targetWords(st, plan.sections.length);
      row.wordsOffPct = Math.round((Math.abs(total - goal) / goal) * 100);
      row.designs = new Set(plan.sections.map((s) => s.design)).size;
      row.placeholders = plan.sections.filter((s) => [s.heading, s.subtitle, ...(s.cards ?? []).flatMap((c) => [c.title, c.body, ...(c.items ?? [])])].some(isPlaceholder)).length;

      if (i < 3) {
        samples.push([
          `### ${i + 1}. ${t.idea} (${t.durationSec}s) — idea: "${ideas[0].title}"`,
          ...plan.sections.map((s, k) => {
            // What is written ON the slide, so the report shows the slides as well as the voiceover.
            const onSlide = [
              s.subtitle ? `subtitle: ${s.subtitle}` : "",
              ...s.points.map((p) => `• ${p}`),
              ...(s.cards ?? []).map((c, j) => `${s.design === "steps" ? "step" : "card"} ${j + 1}: ${[c.title, c.body, ...(c.items ?? []).map((x) => `[${x}]`)].filter(Boolean).join(" — ")}`),
              s.note ? `tip: ${s.note}` : "",
            ].filter(Boolean);
            return `${k + 1}. **${s.heading}** [${s.design}]\n${onSlide.map((l) => `   - ${l}`).join("\n")}\n   > ${s.narration}`;
          }),
          trace.finalProblems.length ? `\nRemaining problems:\n${trace.finalProblems.map((p) => `- ${p}`).join("\n")}` : "",
        ].join("\n"));
      }
      console.log(`${row.finalProblems === 0 ? "ok" : `${row.finalProblems} problem(s)`}${row.repaired ? " (repaired)" : ""}`);
    } catch (e) {
      row.error = e instanceof Error ? e.message : String(e);
      console.log(`FAILED: ${row.error}`);
    }
    row.seconds = Math.round((Date.now() - started) / 100) / 10;
    rows.push(row);
    if (i < topics.length - 1 && delay > 0) await sleep(delay);
  }

  const summary = summarize(rows);
  const text = formatSummary(label, summary);
  console.log(`\n${"=".repeat(60)}\n${text}\n${"=".repeat(60)}`);

  const dir = path.join(process.cwd(), "eval-results");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const file = path.join(dir, `${label.replace(/[^a-z0-9]+/gi, "-")}-${stamp}.md`);
  fs.writeFileSync(file, [
    `# AI provider test: ${label}`, "", "```", text, "```", "",
    "## Topic by topic", "", "| # | Topic | Secs | Calls | First try | After repair | Words off | Designs |", "|---|---|---|---|---|---|---|---|",
    ...rows.map((r, i) => `| ${i + 1} | ${r.topic.slice(0, 50)} | ${r.seconds} | ${r.calls} | ${r.error ? "failed" : r.firstProblems === 0 ? "clean" : `${r.firstProblems} issues`} | ${r.error ? "-" : r.finalProblems === 0 ? "clean" : `${r.finalProblems} issues`} | ${r.error ? "-" : `${r.wordsOffPct}%`} | ${r.designs} |`),
    "", "## Read these yourself", "", "The score cannot judge whether the writing is good or accurate. Here are the first three lessons in full.", "", ...samples,
  ].join("\n"));
  console.log(`\nReport saved: ${file}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
