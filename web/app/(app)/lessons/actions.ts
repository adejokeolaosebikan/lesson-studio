"use server";

import { writingProvider } from "@/lib/ai/writing-choice";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { aiErrorMessage } from "@/lib/ai/errors";
import { logDone, seconds, startActivity } from "@/lib/events";
import { checkClaims, getProvider, proposeIdeas, writePlan } from "@/lib/ai/provider";
import { normalizePlan, type Plan, type Proposal } from "@/lib/ai/prompts";
import type { IdeaState, LessonRow } from "@/lib/lesson-view";
import { approvalProblems } from "@/lib/outline";
import { MAX_SOURCES } from "@/lib/references";
import { checkNamedThings } from "@/lib/command-check";
import { titleWithName } from "@/lib/lesson-focus";
import { roomForShot } from "@/lib/shots";
import { checkGrounding } from "@/lib/grounding";
import { claimNote } from "@/lib/ai/verify";
import { attachScreens, maxScreens, normalizeScreens, REORDER_PREFIX, reorderNote, screenOrder, screensCorpus, uncheckedCount, unknownNames } from "@/lib/screens";
import { whyNotEditable } from "@/lib/lesson-guard";
import { advanceStage } from "@/lib/lesson-steps";
import { defaultTemplateId } from "@/lib/templates";
import { createClient } from "@/lib/supabase/server";
import { DEFAULTS, MAX_SECONDS, MIN_SECONDS, SPEEDS, withDefaultVoice, words, type LessonSettings, type SpeedId } from "@/lib/timing";

export type FormState = { error?: string } | null;

const MAX_PROMPT = 2000;

async function loadLesson(id: string): Promise<{ row: LessonRow; supabase: Awaited<ReturnType<typeof createClient>> } | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("lessons").select("*").eq("id", id).maybeSingle();
  return data ? { row: data as LessonRow, supabase } : null;
}

/** Asks the AI for three ideas and saves them on the lesson. Returns an error message, or null on success. */
async function generateIdeas(row: LessonRow, feedback: string): Promise<string | null> {
  const idea = (row.idea ?? {}) as Partial<IdeaState>;
  const previous = idea.proposals ?? [];
  const supabase = await createClient();
  const started = Date.now();
  const activity = await startActivity(supabase, row.id, "idea", previous.length ? "Asking the AI for new lesson ideas" : "Asking the AI for three lesson ideas");

  let proposals: Proposal[] = [];
  let modelLabel: string;
  try {
    const writer = await writingProvider(row.id);
    modelLabel = writer.label;
    proposals = await proposeIdeas(writer.ai, idea.prompt ?? row.title, previous, feedback, undefined, idea.sources || undefined);
  } catch (e) {
    console.error(`[generateIdeas] ${(e as Error).message}`);
    const message = aiErrorMessage(e, "Couldn't get ideas just now. Try again in a moment.");
    await activity.fail(message);
    return message;
  }
  if (!proposals.length) {
    await activity.fail("The AI didn't return any ideas.");
    return "The AI didn't return any ideas. Try again.";
  }

  const next: IdeaState = {
    prompt: idea.prompt ?? row.title, sources: idea.sources ?? "", proposals, chosen: null,
    feedback, round: (idea.round ?? 0) + 1, approved: false,
  };
  const { error } = await supabase.from("lessons").update({ idea: next }).eq("id", row.id);
  if (error) {
    console.error(`[generateIdeas] save failed: ${error.code} ${error.message}`);
    await activity.fail("The ideas were written but couldn't be saved.");
    return "Couldn't save the ideas. Try again.";
  }
  await activity.done(`${proposals.length} ideas in ${seconds(started)} s · ${modelLabel}`);
  return null;
}

/** New lesson form: saves the brief, gets the first three ideas, then opens the lesson. */
export async function createLesson(_prev: FormState, fd: FormData): Promise<FormState> {
  const prompt = String(fd.get("prompt") ?? "").trim().slice(0, MAX_PROMPT);
  const sources = String(fd.get("sources") ?? "").trim().slice(0, MAX_SOURCES);
  if (!prompt) return { error: "Describe what the lesson should teach first." };

  const supabase = await createClient();
  const templateId = await defaultTemplateId(supabase); // the person's default slide template, if they set one
  const { data, error } = await supabase
    .from("lessons")
    .insert({ title: prompt.slice(0, 70), stage: "idea", ...(templateId ? { settings: { templateId } } : {}), idea: { prompt, sources, proposals: [], chosen: null, feedback: "", round: 0, approved: false } })
    .select("*")
    .single();
  if (error || !data) {
    console.error(`[createLesson] ${error?.code} ${error?.message}`);
    return { error: "Couldn't save the lesson. Check your connection and try again." };
  }
  // The database fills in its own default settings, which still name the old voice. Put the current default voice on instead.
  const settings = withDefaultVoice((data as LessonRow).settings);
  const { error: voiceError } = await supabase.from("lessons").update({ settings }).eq("id", data.id);
  if (voiceError) console.error(`[createLesson] couldn't set the default voice: ${voiceError.code} ${voiceError.message}`); // the lesson still works, with the old voice
  else (data as LessonRow).settings = settings as LessonRow["settings"];
  await generateIdeas(data as LessonRow, ""); // if this fails the lesson still opens, with a "Suggest ideas" button
  redirect(`/lessons/${data.id}`);
}

/** "Suggest ideas" / "Suggest new ideas" on the Idea step. */
export async function suggestIdeas(_prev: FormState, fd: FormData): Promise<FormState> {
  const found = await loadLesson(String(fd.get("lessonId") ?? ""));
  if (!found) return { error: "That lesson wasn't found." };
  if (found.row.stage !== "idea") return { error: "This idea is already approved." };
  const feedback = String(fd.get("feedback") ?? "").trim().slice(0, 1000);
  const error = await generateIdeas(found.row, feedback || (found.row.idea?.proposals?.length ? "Try three different angles." : ""));
  revalidatePath(`/lessons/${found.row.id}`);
  if (error) return { error };
  return null;
}

/**
 * "Edit your brief": the author changes what they originally typed (the brief and the references) while still choosing an idea.
 * The new wording is saved, and three new ideas are written from it. Not allowed once an idea is approved.
 */
export async function updateBrief(_prev: FormState, fd: FormData): Promise<FormState> {
  const found = await loadLesson(String(fd.get("lessonId") ?? ""));
  if (!found) return { error: "That lesson wasn't found." };
  const { row, supabase } = found;
  if (row.stage !== "idea") return { error: "This idea is already approved, so the brief can't change." };
  const prompt = String(fd.get("prompt") ?? "").trim().slice(0, MAX_PROMPT);
  const sources = String(fd.get("sources") ?? "").trim().slice(0, MAX_SOURCES);
  if (!prompt) return { error: "Describe what the lesson should teach first." };

  const idea = (row.idea ?? {}) as Partial<IdeaState>;
  // Ideas written from the old brief no longer fit, so the new round starts with none and none are held against it.
  const next = { ...idea, prompt, sources, proposals: [], chosen: null, approved: false };
  const { data: saved, error } = await supabase.from("lessons").update({ idea: next }).eq("id", row.id).select("id");
  if (error || !saved?.length) {
    console.error(`[updateBrief] ${error ? `${error.code} ${error.message}` : "changed nothing"}`);
    return { error: "Couldn't save your changes. Try again." };
  }
  const failed = await generateIdeas({ ...row, idea: next } as LessonRow, "");
  revalidatePath(`/lessons/${row.id}`);
  return failed ? { error: failed } : null;
}

/** "Approve this idea": names the lesson after it and moves on to the Outline step. */
export async function approveIdea(_prev: FormState, fd: FormData): Promise<FormState> {
  const found = await loadLesson(String(fd.get("lessonId") ?? ""));
  if (!found) return { error: "That lesson wasn't found." };
  const { row, supabase } = found;
  if (row.stage !== "idea") return { error: "This idea is already approved." }; // never send a lesson back once it has moved on

  const idea = (row.idea ?? {}) as Partial<IdeaState>;
  const index = Number(fd.get("chosen"));
  const picked = Number.isInteger(index) ? idea.proposals?.[index] : undefined;
  if (!picked) return { error: "Pick one of the ideas first." };
  // The author may have changed the wording before approving: use theirs, tidied and kept to a sane length, else the AI's.
  const edited = (name: string, max: number, fallback: string) => String(fd.get(name) ?? "").replace(/\s+/g, " ").trim().slice(0, max) || fallback;
  const proposal = {
    ...picked,
    title: edited("title", 120, picked.title),
    hook: edited("hook", 240, picked.hook),
    objective: edited("objective", 300, picked.objective),
    audience: edited("audience", 160, picked.audience),
  };

  const { error } = await supabase
    .from("lessons")
    .update({ title: proposal.title, stage: "outline", idea: { ...idea, chosen: index, approved: true, approvedProposal: proposal } })
    .eq("id", row.id);
  if (error) {
    console.error(`[approveIdea] ${error.code} ${error.message}`);
    return { error: "Couldn't save your choice. Try again." };
  }
  await logDone(supabase, row.id, "idea", "Idea approved", proposal.title);
  revalidatePath(`/lessons/${row.id}`);
  return null;
}

// ---------- Step 2: outline and script ----------

const MAX_DRAFT_CHARS = 100_000;

/** The editor's current text, sent along with a button press so the server never works from a stale copy. */
function parseDraft(fd: FormData, fallbackTitle: string): Plan | null {
  const raw = String(fd.get("draft") ?? "");
  if (!raw || raw.length > MAX_DRAFT_CHARS) return null;
  try {
    return normalizePlan(JSON.parse(raw), fallbackTitle);
  } catch {
    return null;
  }
}

function readSettings(fd: FormData, row: LessonRow): LessonSettings | string {
  const durationSec = Math.round(Number(fd.get("durationSec")));
  const speed = String(fd.get("speed"));
  if (!(durationSec >= MIN_SECONDS && durationSec <= MAX_SECONDS)) return `Pick a length between ${MIN_SECONDS} and ${MAX_SECONDS} seconds.`;
  if (!SPEEDS.some((s) => s.id === speed)) return "Pick a speaking pace.";
  return { ...DEFAULTS, ...(row.settings ?? {}), durationSec, speed: speed as SpeedId };
}

/** Writes (or rewrites) the outline and script with the chosen length and pace. */
export async function writeOutline(_prev: FormState, fd: FormData): Promise<FormState> {
  const found = await loadLesson(String(fd.get("lessonId") ?? ""));
  if (!found) return { error: "That lesson wasn't found." };
  const { row, supabase } = found;
  const blocked = await whyNotEditable(supabase, row, "outline");
  if (blocked) return { error: blocked };

  const settings = readSettings(fd, row);
  if (typeof settings === "string") return { error: settings };

  const idea = (row.idea ?? {}) as Partial<IdeaState>;
  const note = String(fd.get("note") ?? "").trim().slice(0, 1500);
  const current = parseDraft(fd, row.title) ?? row.plan;

  // The screens the author captured. A form that doesn't send them (the "rewrite with a note" box) keeps the saved ones.
  const sentScreens = fd.get("screens");
  let screens = normalizeScreens(idea.screens);
  if (typeof sentScreens === "string") {
    try { screens = normalizeScreens(JSON.parse(sentScreens)); } catch { return { error: "Couldn't read your screens. Remove them and add them again." }; }
  }
  if (screens.some((s) => !s.src.includes(`/${row.id}/`))) return { error: "One of the screens belongs to a different lesson. Remove it and add it again." };
  // Nothing the AI worked out about a screen goes into a lesson until the author has looked at it and said it is right.
  const unchecked = uncheckedCount(screens);
  if (unchecked) return { error: `Check ${unchecked === 1 ? "the screen" : `the ${unchecked} screens`} the AI read first: say "That's right" or correct it. Then write the outline.` };
  const fits = maxScreens(settings.durationSec);
  if (screens.length > fits) {
    return { error: `This length fits ${fits} screen${fits === 1 ? "" : "s"} (the first and last slides are the opening and the recap), and you added ${screens.length}. Pick a longer length or remove ${screens.length - fits}.` };
  }

  const keepOrder = fd.get("keepOrder") === "1";
  const started = Date.now();
  const activity = await startActivity(supabase, row.id, "outline", row.plan ? "Rewriting the outline and script" : "Writing the outline and script");

  let plan: Plan | null = null;
  let modelLabel: string;
  try {
    const writer = await writingProvider(row.id);
    modelLabel = writer.label;
    plan = await writePlan(writer.ai, {
      proposal: idea.approvedProposal ?? { title: row.title },
      idea: idea.prompt ?? row.title,
      settings,
      note: note || undefined,
      currentPlan: current,
      sources: idea.sources || undefined,
      screens: screens.length ? screens : undefined,
      keepOrder,
    });
  } catch (e) {
    console.error(`[writeOutline] ${(e as Error).message}`);
    const message = aiErrorMessage(e, "Couldn't write the outline just now. Try again in a moment.");
    await activity.fail(message);
    revalidatePath(`/lessons/${row.id}`);
    return { error: message };
  }
  if (!plan) {
    await activity.fail("The AI's answer came back in the wrong shape.");
    revalidatePath(`/lessons/${row.id}`);
    return { error: "The AI's answer came back in the wrong shape. Try again." };
  }

  plan = { ...plan, title: titleWithName(plan.title, idea.sources ?? "") };

  // Teaching slides must quote a line of the references. The quotes are checked, then removed; slides without a real one are flagged.
  const grounded = checkGrounding(plan.sections, idea.sources ?? "");
  plan = { ...plan, sections: grounded.sections as typeof plan.sections, assumptions: [...(plan.assumptions ?? []), ...grounded.notes] };

  // Every command, file name and path on the slides must be written somewhere in the author's references or own words.
  // Plain text matching: a made-up `/command` is flagged by name, so the author finds it before a viewer types it.
  const named = checkNamedThings(plan.sections, `${idea.sources ?? ""}\n${idea.prompt ?? ""}\n${note}`);
  if (named.length) plan = { ...plan, assumptions: [...(plan.assumptions ?? []), ...named] };

  // A second AI call, separate from the writer, lists what the lesson says that none of the author's sources say.
  if (screens.length || idea.sources?.trim()) {
    try {
      const claims = await checkClaims(getProvider(), {
        slides: plan.sections, references: idea.sources, screens: screens.length ? screens : undefined,
        author: [idea.prompt, idea.approvedProposal?.title, idea.approvedProposal?.objective, idea.approvedProposal?.audience, note].filter(Boolean).join("\n"),
      });
      plan = { ...plan, assumptions: [...(plan.assumptions ?? []), ...claims.map(claimNote)] };
    } catch (e) {
      console.error(`[writeOutline] fact check failed: ${(e as Error).message}`);
      plan = { ...plan, assumptions: [...(plan.assumptions ?? []), "I couldn't double-check this script against your sources just now. Read every slide against them before you approve."] };
    }
  }

  // A slide that asks for a screenshot keeps its text on the left, so the right side is clearly where the picture goes.
  plan = { ...plan, sections: plan.sections.map((sec) => (sec.screen ? sec : roomForShot(sec))) };

  // Each screen's picture goes on the slide the AI gave it to, with an arrow on the thing to click.
  if (screens.length) {
    const moved = keepOrder ? null : reorderNote(screenOrder(plan.sections, screens.length), plan.orderWhy);
    const captions = plan.sections.map((sec) => sec.caption ?? "");
    const attached = attachScreens(plan.sections, screens);
    plan = {
      ...plan,
      orderWhy: undefined,
      sections: attached.sections,
      assumptions: [...(moved ? [moved] : []), ...(plan.assumptions ?? []).filter((a) => !a.startsWith(REORDER_PREFIX)), ...attached.unused.map((n) => `Screen ${n} isn't on any slide. Add a slide for it, or remove it.`)],
    };
    // Anything the script calls a button, menu or page that is on none of the screens (and not in the author's own words) is a guess: say so.
    const known = `${screensCorpus(screens)} ${idea.sources ?? ""} ${idea.prompt ?? ""} ${note}`;
    const guesses: string[] = [];
    plan.sections.forEach((sec, i) => {
      const text = [sec.heading, sec.narration, captions[i], ...(sec.points ?? [])].join(" ");
      for (const n of unknownNames(text, known)) guesses.push(`Slide ${i + 1} names “${n}”, which isn't on any of your screens. Check it's real, or change the script.`);
    });
    if (guesses.length) plan = { ...plan, assumptions: [...(plan.assumptions ?? []), ...guesses] };
  }

  const { data: saved, error } = await supabase
    .from("lessons")
    .update({ title: plan.title, settings, idea: { ...idea, screens }, plan: { ...plan, rev: (row.plan?.rev ?? 0) + 1, approved: false } })
    .eq("id", row.id)
    .select("id");
  if (error) {
    console.error(`[writeOutline] save failed: ${error.code} ${error.message}`);
    await activity.fail("The outline was written but couldn't be saved.");
    revalidatePath(`/lessons/${row.id}`);
    return { error: "Couldn't save the outline. Try again." };
  }
  if (!saved?.length) {
    // The database refuses a change to someone else's lesson by changing nothing, with no error. Say so instead of looking like it worked.
    const { data: auth } = await supabase.auth.getUser();
    console.error(`[writeOutline] save changed nothing: signed in as ${auth.user?.id ?? "nobody"}, lesson owner ${(row as { owner_id?: string }).owner_id ?? "unknown"}`);
    await activity.fail("The outline was written but couldn't be saved.");
    revalidatePath(`/lessons/${row.id}`);
    return { error: "The outline was written, but this account isn't allowed to change this lesson, so it wasn't saved. Sign in with the account that created the lesson." };
  }
  const totalWords = plan.sections.reduce((n, s) => n + words(s.narration), 0);
  await activity.done(`${plan.sections.length} slides, ${totalWords} words, in ${seconds(started)} s · ${modelLabel}`);
  revalidatePath(`/lessons/${row.id}`);
  return null;
}

/** Autosave while the user edits. Called straight from the editor, not from a form. */
export async function savePlan(lessonId: string, draft: unknown): Promise<FormState> {
  const found = await loadLesson(String(lessonId));
  if (!found) return { error: "That lesson wasn't found." };
  const { row, supabase } = found;
  if (!row.plan) return { error: "Write the outline first." };
  const blocked = await whyNotEditable(supabase, row, "outline");
  if (blocked) return { error: blocked };
  if (JSON.stringify(draft ?? null).length > MAX_DRAFT_CHARS) return { error: "That's too much text to save." };

  const plan = normalizePlan(draft, row.title);
  if (!plan) return { error: "Couldn't read your edits." };

  const { error } = await supabase
    .from("lessons")
    .update({ title: plan.title, plan: { ...plan, rev: row.plan.rev ?? 1, approved: row.plan.approved ?? false } })
    .eq("id", row.id);
  if (error) {
    console.error(`[savePlan] ${error.code} ${error.message}`);
    return { error: "Couldn't save." };
  }
  return null;
}

/** "Approve and build slides": locks the outline and moves on. */
export async function approveOutline(_prev: FormState, fd: FormData): Promise<FormState> {
  const found = await loadLesson(String(fd.get("lessonId") ?? ""));
  if (!found) return { error: "That lesson wasn't found." };
  const { row, supabase } = found;
  const blocked = await whyNotEditable(supabase, row, "outline");
  if (blocked) return { error: blocked };

  const plan = parseDraft(fd, row.title) ?? row.plan;
  if (!plan) return { error: "Write the outline first." };
  const problems = approvalProblems(plan);
  if (problems.length) return { error: problems.join(" ") };

  const { error } = await supabase
    .from("lessons")
    .update({ title: plan.title, stage: advanceStage(row.stage, "slides"), plan: { ...plan, rev: row.plan?.rev ?? 1, approved: true } })
    .eq("id", row.id);
  if (error) {
    console.error(`[approveOutline] ${error.code} ${error.message}`);
    return { error: "Couldn't approve the outline. Try again." };
  }
  await logDone(supabase, row.id, "outline", "Outline approved", `${plan.sections.length} slides`);
  revalidatePath(`/lessons/${row.id}`);
  return null;
}
