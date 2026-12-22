import { checkNamedThings } from "@/lib/command-check";
import { titleWithName } from "@/lib/lesson-focus";
import { bindTables, visualProblems } from "../evidence";
import { motionFor } from "../motion";
import { roomForShot } from "@/lib/shots";
import { checkGrounding, quoteFound, supportsSlide } from "@/lib/grounding";
import { claimNote, slideText, type Claim } from "@/lib/ai/verify";
import { attachScreens, maxScreens, normalizeScreens, REORDER_PREFIX, reorderNote, screenOrder, screensCorpus, uncheckedCount, unknownNames } from "@/lib/screens";
import type { Screen } from "@/lib/screens";
import type { IdeaState, LessonRow } from "@/lib/lesson-view";
import { normalizePlan, planPrompt, scriptFits, type Plan, type PlanPromptInput, type Section } from "./prompts";
import { clampPlan, planProblems, repairPrompt } from "./validate";
import { verifyLesson, getProvider, type AIProvider } from "./provider";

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

// The verifier can supply a better citation for an otherwise unchanged slide.
// Require the literal span in the source body and check its relevance separately.
// Never let a citation erase a claim warning, or replace a valid quote.
export function recoverEvidence(draft: Plan, sources: string, claims: Claim[], evidence: unknown): Plan {
  if (!Array.isArray(evidence)) return draft;
  const body = sources.replace(/^\[(?:File|Note|Skill): .*?\]$/gm, "");
  const sections = draft.sections.map((s, i) => {
    if (!i || s.treatment === "table" || i === draft.sections.length - 1 || s.screen || claims.some(c => c.slide === i+1)) return s;
    if (quoteFound(s.source, sources) && supportsSlide(s, sources)) return s;
    const matches = evidence.filter(e => e?.slide === i+1);
    if (matches.length !== 1) return s;
    const quote = matches[0].quote;
    if (typeof quote !== "string" || quote.length > 240 || !quote.trim() || !body.includes(quote.trim())) return s;
    const candidate = { ...s, source: quote.trim() };
    return quoteFound(candidate.source, body) && supportsSlide(candidate, body) ? candidate : s;
  });
  return { ...draft, sections };
}

// Each proposed replacement must pass the same checks as the original.
export async function correctClaims(draft: Plan, claims: Claim[],
  sources: string, author: string, verifier: AIProvider, { writer, settings }: FirstDraft, narrow = false) {
  if (!sources.trim() || draft.sections.some(hasMedia)) return;
  const original = checkGrounding(draft.sections, sources);
  const visible = visualProblems(draft.sections, sources);
  if (!claims.length && !original.notes.length && !visible.length) return;
  const prompt = planPrompt({ idea: author, proposal: { title: draft.title }, settings, sources });
  const feedback = claims.map(c => `Slide ${c.slide}: ${c.claim} — ${c.why}`);
  feedback.push(...original.notes, ...visible);
  feedback.push("Fix the cited passages and claims. Preserve the slide count, length and unaffected material. Each teaching slide needs a contiguous excerpt containing the key terms actually used. Retain qualifications in every paraphrase and answer.");
  feedback.push("The previous draft is not evidence. Remove unsupported details even from the title. Keep the same teaching goal and use a narrower example if needed. Include exact source quotes. Make the visible cards demonstrate the specific example being narrated. If the evidence is missing from a chart, change the chart or teach only the displayed values.");
  // Repeating the rejected script can anchor the next attempt to an
  // invented premise. Rebuild only the last attempt from the source.
  const instruction = narrow ? `${prompt}

Rebuild from evidence. The title suggests a topic only. It may contain a false premise. Preserve the author's teaching goal and narrow it to one worked example explicitly in the reference. Replace unsupported wording even in the title.
- Pick the shortest complete passage you can demonstrate. Copy a contiguous excerpt into source before writing the cards. Keep its precise nouns and qualifications. For formatted text, quote inside one cell or line. For tables, compare two named rows and show the actual values. Do not interpret unexplained labels, dates or units.
- Use an observation for the opening, one spoken sentence per reveal, and a check whose evidence is visible. Never ask about a missing row. Avoid extra advice, invented names and practice tasks. Leave exact syntax on screen and say it in plain words.
- Check the narration word budget and slide count before returning only the lesson JSON.`
    : repairPrompt(prompt, draft, feedback);
  const raw = await writer.json({ kind: "plan", settings, title: draft.title, prompt: instruction });
  const candidate = normalizePlan(raw, draft.title);
  if (!candidate || candidate.sections.length !== draft.sections.length || candidate.sections.some(hasMedia)) return;
  bindTables(candidate.sections, sources);
  const fixed = clampPlan(candidate);
  if (visualProblems(fixed.sections, sources).length) return;
  if (planProblems(fixed, settings).length || !scriptFits(fixed.sections, settings)) return;
  // Rechecking the same assertion can produce a different verdict. Keep
  // the previous warning if the writer left the flagged slide unchanged.
  if (claims.some(({ slide }) => {
    const i = slide - 1;
    return slideText(fixed.sections[i], i) === slideText(draft.sections[i], i);
  })) return;
  const check = await verifyLesson(verifier, { slides: fixed.sections, references: sources, author, seekEvidence: true });
  const remaining = check.claims;
  const supported = recoverEvidence(fixed, sources, remaining, check.evidence);
  const grounded = checkGrounding(supported.sections, sources);
  if (narrow && (remaining.length || grounded.notes.length)) return;
  if (grounded.notes.length > original.notes.length) return;
  if (remaining.length < claims.length ||
      (!remaining.length && (visible.length || grounded.notes.length < original.notes.length))) {
    return { draft: supported, claims: remaining };
  }
}

export async function reviewPlan(draft: Plan, idea: Partial<IdeaState>, screens: Screen[], note: string, keepOrder: boolean, first?: FirstDraft): Promise<Plan> {
  let grounded = checkGrounding(draft.sections, idea.sources ?? "");
  const author = [idea.prompt, note].filter(Boolean).join("\n");
  const warnings: string[] = [];
  if (screens.length || idea.sources?.trim()) {
    try {
      const verifier = getProvider();
      const canRepair = first && !screens.length && !note && !draft.sections.some(hasMedia);
      const check = await verifyLesson(verifier, { slides: grounded.sections, references: idea.sources, screens, author, seekEvidence: !!canRepair });
      let claims = check.claims;
      if (canRepair && idea.sources) {
        draft = recoverEvidence(draft, idea.sources, claims, check.evidence);
        grounded = checkGrounding(draft.sections, idea.sources);
        // One revision, then at most one narrower attempt if issues remain.
        // A failed provider call stops retries and retains the last checked draft.
        const initial = draft;
        for (const narrow of [false, true]) {
          if (!claims.length && !grounded.notes.length && !visualProblems(draft.sections, idea.sources).length) break;
          try {
            const result = await correctClaims(draft, claims, idea.sources, author, verifier, first, narrow);
            if (!result) continue;
            draft = result.draft;
            grounded = checkGrounding(draft.sections, idea.sources);
            claims = result.claims;
          } catch {
            break;
          }
        }
        if (draft !== initial) warnings.push("The writer revised this draft after a source check. Confirm the examples and conclusions before approving.");
      }
      warnings.push(...claims.map(claimNote));
    } catch {
      warnings.push("I couldn't double-check this script against your sources just now. Read every slide against them before you approve.");
    }
  }
  if (idea.sources && !screens.length) warnings.push(...visualProblems(grounded.sections,idea.sources));
  const assumptions = [...(draft.assumptions ?? []).filter(a => !a.startsWith(REORDER_PREFIX)), ...grounded.notes, ...warnings];

  draft = { ...draft, title: titleWithName(draft.title, idea.sources) };
  assumptions.push(...checkNamedThings(grounded.sections, [idea.sources, author].join("\n")));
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
