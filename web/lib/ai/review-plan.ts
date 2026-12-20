import { motionFor } from "../motion";
import { roomForShot } from "@/lib/shots";
import { checkGrounding } from "@/lib/grounding";
import { claimNote, type Claim } from "@/lib/ai/verify";
import { attachScreens, maxScreens, normalizeScreens, REORDER_PREFIX, reorderNote, screenOrder, screensCorpus, uncheckedCount, unknownNames } from "@/lib/screens";
import type { Screen } from "@/lib/screens";
import type { IdeaState, LessonRow } from "@/lib/lesson-view";
import { normalizePlan, planPrompt, scriptFits, type Plan, type PlanPromptInput, type Section } from "./prompts";
import { clampPlan, planProblems, repairPrompt } from "./validate";
import { checkClaims, getProvider, type AIProvider } from "./provider";

export function submittedScreens(value: FormDataEntryValue | null, saved: Screen[] | undefined, row: Pick<LessonRow, "id" | "owner_id">, duration: number): Screen[] | string {
  let raw: unknown = saved ?? [];
  const invalid = "Couldn't read all your screens. Check the pictures and try again.";
  if (value !== null) {
    if (typeof value !== "string") return invalid;
    try { raw = JSON.parse(value); } catch { return invalid; }
  }
  const screens = normalizeScreens(raw);
  if (!Array.isArray(raw) || raw.length !== screens.length) return invalid;
  if (screens.some(s => !s.src.startsWith(`/api/slide-image/${row.owner_id}/${row.id}/`))) return invalid;
  if (uncheckedCount(screens) || screens.some(s => !s.note && !s.shows)) return "Describe and confirm each screenshot before writing.";
  const fits = maxScreens(duration);
  if (screens.length > fits) return `This length fits ${fits} screenshots. Pick a longer length or remove ${screens.length - fits}.`;
  return screens;
}

type FirstDraft = { writer: AIProvider; settings: PlanPromptInput["settings"] };

function hasMedia(s: Section) {
  return s.screen || s.shot || s.recording || s.speaker || s.extras?.length || s.overrides || s.background;
}

// Some writers return a complete conditional as a numbered procedure.
// Only infer a branch when every case has a comparison and a final fallback.
export function directCases(s: Section): Section {
  if (s.treatment || hasMedia(s) || s.points.length || s.note || s.design !== "numbered-list") return s;
  const labels = s.cards?.map(c => c.title?.trim() ?? "") ?? [];
  if (!/^(else|otherwise)$/i.test(labels.at(-1) ?? "") ||
      !labels.slice(0, -1).every(label => /^\w+\s*(?:[<>]=?|[!=]=)\s*.+$/.test(label))) return s;
  const directed = { ...s, treatment: "decision" as const };
  return motionFor(directed) === "decision" ? directed : s;
}

// One correction and a fresh check. Never loop, replace a user edit, or lose
// the original warnings when a provider times out or returns malformed JSON.
export async function correctClaims(draft: Plan, claims: Claim[],
  sources: string, author: string, verifier: AIProvider, { writer, settings }: FirstDraft) {
  if (!claims.length || !sources.trim() || draft.sections.some(hasMedia)) return;
  const prompt = planPrompt({ idea: author, proposal: { title: draft.title }, settings, sources });
  const feedback = claims.map(c => `Slide ${c.slide}: ${c.claim} — ${c.why}`);
  feedback.push("The previous draft is not evidence. Remove unsupported details even from the title. Keep the same teaching goal and use a narrower example if needed. Include exact source quotes. Make the visible cards demonstrate the specific example being narrated. If the evidence is missing from a chart, change the chart or teach only the displayed values.");
  const raw = await writer.json({ kind: "plan", settings, title: draft.title, prompt: repairPrompt(prompt, draft, feedback) });
  const candidate = normalizePlan(raw, draft.title);
  if (!candidate || candidate.sections.length !== draft.sections.length || candidate.sections.some(hasMedia)) return;
  const fixed = clampPlan(candidate);
  if (planProblems(fixed, settings).length || !scriptFits(fixed.sections, settings)) return;
  const grounded = checkGrounding(fixed.sections, sources);
  if (grounded.notes.length > checkGrounding(draft.sections, sources).notes.length) return;
  const remaining = await checkClaims(verifier, { slides: grounded.sections, references: sources, author });
  if (remaining.length < claims.length) return { draft: fixed, claims: remaining };
}

export async function reviewPlan(draft: Plan, idea: Partial<IdeaState>, screens: Screen[], note: string, keepOrder: boolean, first?: FirstDraft): Promise<Plan> {
  let grounded = checkGrounding(draft.sections, idea.sources ?? "");
  const author = [idea.prompt, note].filter(Boolean).join("\n");
  const warnings: string[] = [];
  if (screens.length || idea.sources?.trim()) {
    try {
      const verifier = getProvider();
      let claims = await checkClaims(verifier, { slides: grounded.sections, references: idea.sources, screens, author });
      if (first && !screens.length && !note && idea.sources) {
        const result = await correctClaims(draft, claims, idea.sources, author, verifier, first).catch(() => undefined);
        if (result) {
          draft = result.draft;
          grounded = checkGrounding(draft.sections, idea.sources);
          claims = result.claims;
          warnings.push("The writer revised this draft after a source check. Confirm the examples and conclusions before approving.");
        }
      }
      warnings.push(...claims.map(claimNote));
    } catch {
      warnings.push("I couldn't double-check this script against your sources just now. Read every slide against them before you approve.");
    }
  }
  const assumptions = [...(draft.assumptions ?? []).filter(a => !a.startsWith(REORDER_PREFIX)), ...grounded.notes, ...warnings];

  const known = [screensCorpus(screens), idea.sources, author].join(" ");
  const slides = grounded.sections.map((sec, i) => {
    if (first && !screens.length && !note && !sec.shot) return directCases(sec);
    if (sec.screen || !sec.shot) return sec;
    if (screens.length || i === 0 || i === grounded.sections.length - 1) {
      return { ...sec, shot: undefined };
    }
    const names = unknownNames(`${sec.shot.capture} ${sec.shot.point}`, known);
    if (!names.length) return roomForShot(sec);
    assumptions.push(`Slide ${i + 1} suggests “${names.join("”, “")}”, which I couldn't verify. Check the real screen before pointing to a control.`);
    return roomForShot({ ...sec, shot: { capture: "Show the step as it appears in your app.", point: "" } });
  });
  if (!screens.length) return { ...draft, sections: slides, assumptions };
  const moved = keepOrder ? null : reorderNote(screenOrder(slides, screens.length), draft.orderWhy);
  if (moved) assumptions.unshift(moved);
  slides.forEach((sec, i) => {
    const text = [sec.heading, sec.narration, sec.caption, ...sec.points].join(" ");
    for (const name of unknownNames(text, known)) {
      assumptions.push(`Slide ${i + 1} names “${name}”, which isn't on any of your screens. Check it's real, or change the script.`);
    }
  });
  const { sections } = attachScreens(slides, screens);
  return { ...draft, sections, assumptions, orderWhy: undefined };
}
