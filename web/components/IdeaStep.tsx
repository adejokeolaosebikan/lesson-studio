"use client";

import { useReportLessonWork } from "./LessonWork";

import { useActionState, useState } from "react";
import { approveIdea, suggestIdeas, updateBrief, type FormState } from "@/app/(app)/lessons/actions";
import SubmitButton from "@/components/SubmitButton";
import type { Proposal } from "@/lib/ai/prompts";
import { referenceNames } from "@/lib/references";

const err = (s: FormState) => (s?.error ? <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{s.error}</p> : null);

/** "Using 3 references: a, b, c". Plain pasted text has no names, so it just says it is being used. */
function referenceSummary(sources: string): string {
  const names = referenceNames(sources);
  if (!names.length) return "Using the text you added";
  const shown = names.slice(0, 3).join(", ");
  return `Using ${names.length} ${names.length === 1 ? "reference" : "references"}: ${shown}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
}

export default function IdeaStep({ lessonId, prompt, sources, proposals }: { lessonId: string; prompt: string; sources: string; proposals: Proposal[] }) {
  const [suggestState, suggest, suggesting] = useActionState<FormState, FormData>(suggestIdeas, null);
  const [approveState, approve, approving] = useActionState<FormState, FormData>(approveIdea, null);
  const [briefState, saveBrief, savingBrief] = useActionState<FormState, FormData>(updateBrief, null);
  const [chosen, setChosen] = useState<number | null>(null);
  useReportLessonWork(suggesting, "idea", "Writing lesson ideas");
  const busy = suggesting || approving || savingBrief;

  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 1 · Idea</p>
        <h2 className="text-2xl font-extrabold">{proposals.length ? "Pick the lesson to make" : "Get ideas for this lesson"}</h2>
        <p className="text-muted">Your brief: {prompt}</p>
      </div>

      <details className="grid gap-3 rounded-2xl border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold">Edit your brief</summary>
        <form action={saveBrief} className="mt-3 grid gap-3">
          <input type="hidden" name="lessonId" value={lessonId} />
          <label className="grid gap-1.5 text-sm font-semibold">
            What the lesson should teach
            <textarea name="prompt" defaultValue={prompt} rows={3} maxLength={2000} required disabled={busy} className="rounded-2xl border border-line p-3 font-normal outline-none focus:border-blue" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            References (optional)
            <textarea name="sources" defaultValue={sources} rows={6} disabled={busy} className="rounded-2xl border border-line p-3 font-normal outline-none focus:border-blue" />
          </label>
          <p className="text-sm text-muted">Saving writes three new ideas from your new wording. The ideas below will be replaced.</p>
          {err(briefState)}
          <div><SubmitButton pending={savingBrief} pendingText="Saving and thinking up ideas…" disabled={busy}>Save and get new ideas</SubmitButton></div>
        </form>
      </details>

      {sources && (
        <details className="rounded-2xl bg-blue-soft px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">{referenceSummary(sources)}</summary>
          <p className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{sources}</p>
        </details>
      )}

      {!proposals.length && (
        <form action={suggest} className="grid gap-4">
          <input type="hidden" name="lessonId" value={lessonId} />
          {err(suggestState)}
          <div><SubmitButton pending={suggesting} pendingText="Thinking up ideas…">Suggest ideas</SubmitButton></div>
        </form>
      )}

      {proposals.length > 0 && (
        <>
          <form action={approve} className="grid gap-4">
            <input type="hidden" name="lessonId" value={lessonId} />
            <div role="radiogroup" aria-label="Lesson ideas" className="grid gap-3">
              {proposals.map((p, i) => (
                <div key={i} className={`grid gap-3 rounded-3xl border p-5 transition ${chosen === i ? "border-blue bg-blue-soft" : "border-line bg-white hover:border-blue/50"}`}>
                  <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-3">
                    <input
                      type="radio" name="chosen" value={i} checked={chosen === i} disabled={busy}
                      onChange={() => setChosen(i)} className="mt-1.5 accent-blue"
                    />
                    <div className="grid gap-1">
                      <h3 className="text-lg font-bold">{p.title}</h3>
                      <p>&ldquo;{p.hook}&rdquo;</p>
                      <p className="text-sm text-muted">{p.objective}</p>
                      <p className="text-sm text-muted">For: {p.audience}</p>
                    </div>
                  </label>
                  {chosen === i && (
                    <fieldset className="m-0 grid min-w-0 gap-3 rounded-2xl border-0 bg-white p-4" disabled={busy}>
                      <p className="text-sm font-bold">Change anything before you approve</p>
                      <label className="grid gap-1 text-sm font-semibold">Title
                        <input name="title" defaultValue={p.title} maxLength={120} className="rounded-xl border border-line px-3 py-2 font-normal outline-none focus:border-blue" />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold">Opening line (the hook)
                        <input name="hook" defaultValue={p.hook} maxLength={240} className="rounded-xl border border-line px-3 py-2 font-normal outline-none focus:border-blue" />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold">What the learner can do afterwards
                        <textarea name="objective" defaultValue={p.objective} rows={2} maxLength={300} className="rounded-xl border border-line px-3 py-2 font-normal outline-none focus:border-blue" />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold">Who it is for
                        <input name="audience" defaultValue={p.audience} maxLength={160} className="rounded-xl border border-line px-3 py-2 font-normal outline-none focus:border-blue" />
                      </label>
                    </fieldset>
                  )}
                </div>
              ))}
            </div>
            {err(approveState)}
            <div className="flex justify-end">
              <SubmitButton pending={approving} pendingText="Saving…" disabled={chosen === null || busy}>Approve this idea</SubmitButton>
            </div>
          </form>

          <details className="grid gap-3 rounded-2xl border border-line p-4">
            <summary className="cursor-pointer text-sm font-semibold">None of these? Give feedback and get new ideas</summary>
            <form action={suggest} className="mt-3 grid gap-3">
              <input type="hidden" name="lessonId" value={lessonId} />
              <label className="grid gap-1.5 text-sm font-semibold">
                What should change?
                <textarea
                  name="feedback" rows={2} maxLength={1000} disabled={busy}
                  placeholder="Example: Make it more practical, aimed at engineers"
                  className="rounded-2xl border border-line p-3 font-normal outline-none focus:border-blue"
                />
              </label>
              {err(suggestState)}
              <div><SubmitButton variant="ghost" pending={suggesting} pendingText="Thinking up ideas…" disabled={busy}>Suggest new ideas</SubmitButton></div>
            </form>
          </details>
        </>
      )}
    </div>
  );
}
