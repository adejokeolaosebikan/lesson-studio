"use client";

import { useActionState, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { createLesson, type FormState } from "@/app/(app)/lessons/actions";
import ReferencesField from "@/components/ReferencesField";
import { freeLine, TOPIC_IDEAS } from "@/lib/onboarding";

/** A lesson brief for the first visit, with editable examples and optional references. */
export default function StartCard({ videosPerDay }: { videosPerDay: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createLesson, null);
  const [reading, setReading] = useState(false);
  const [prompt, setPrompt] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  return (
    <form action={action} data-tour="start" className="authoring-surface grid grid-cols-[minmax(0,1fr)] gap-4" aria-label="Start a lesson">
      <label htmlFor="start-prompt" className="text-xl font-semibold">What&apos;s your lesson about?</label>

      <div className="grid gap-2">
        <textarea
          id="start-prompt" ref={box} name="prompt" rows={2} required maxLength={2000} disabled={pending}
          value={prompt} onChange={(e) => setPrompt(e.target.value)}
          placeholder="How to give feedback that lands"
          className="authoring-input min-h-20 text-base placeholder:text-muted"
        />
        <button
          type="submit" disabled={pending || reading || !prompt.trim()} aria-label={pending ? "Writing lesson ideas" : "Suggest lesson ideas"}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-lg bg-blue px-4 text-sm font-semibold text-[var(--on-blue)] transition hover:bg-blue-deep disabled:opacity-50"
        >
          {pending ? "Writing lesson ideas…" : "Suggest lesson ideas"}
          {!pending && <ArrowRight size={16} aria-hidden />}
        </button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Topic ideas">
        {TOPIC_IDEAS.map((t) => (
          <button
            key={t.label} type="button" disabled={pending}
            onClick={() => { setPrompt(t.text); box.current?.focus(); }}
            className="authoring-option"
          >
            {t.label}
          </button>
        ))}
      </div>

      <details className="authoring-disclosure">
        <summary>Add references <span className="font-normal text-muted">(optional)</span></summary>
        <div className="mt-3"><ReferencesField onBusy={setReading} disabled={pending} /></div>
      </details>

      {pending && <p role="status" className="text-sm">Coming up with ideas…</p>}
      {state?.error && <p role="alert" className="rounded-lg bg-[#3e252a] px-4 py-3 text-sm text-[#ffc4cd]">{state.error}</p>}
      <p className="text-xs text-muted">{freeLine(videosPerDay)}</p>
    </form>
  );
}
