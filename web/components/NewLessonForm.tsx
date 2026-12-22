"use client";

import { useActionState, useRef, useState } from "react";
import { createLesson, type FormState } from "@/app/(app)/lessons/actions";
import ReferencesField from "@/components/ReferencesField";
import SubmitButton from "@/components/SubmitButton";
import { TOPIC_IDEAS } from "@/lib/onboarding";

const box = "authoring-input font-normal";

/** A lesson brief with example topics and optional reference material. */
export default function NewLessonForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createLesson, null);
  const [reading, setReading] = useState(false);
  const [prompt, setPrompt] = useState("");
  const promptBox = useRef<HTMLTextAreaElement>(null);

  const sources = (
    <div className="grid gap-2 text-sm font-semibold">
      <ReferencesField onBusy={setReading} disabled={pending} />
    </div>
  );

  return (
    <form action={action} className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <label className="grid gap-2 text-sm font-semibold">
        Your idea
        <textarea
          ref={promptBox} name="prompt" rows={4} required maxLength={2000} disabled={pending} value={prompt} onChange={(e) => setPrompt(e.target.value)}
          placeholder="How should a new team lead give useful feedback?" className={box}
        />
      </label>

      {state?.error && <p role="alert" className="rounded-xl bg-[#3e252a] px-4 py-3 text-sm text-[#ffc4cd]">{state.error}</p>}

      <div>
        <SubmitButton disabled={reading} pending={pending} pendingText="Writing lesson ideas…">Suggest ideas</SubmitButton>
      </div>

      <div className="grid gap-2" role="group" aria-label="Topic ideas">
        <p className="text-sm font-semibold">Example topics</p>
        <div className="flex flex-wrap gap-2">
          {TOPIC_IDEAS.map((t) => (
            <button
              key={t.label} type="button" disabled={pending}
              onClick={() => { setPrompt(t.text); promptBox.current?.focus(); }}
              className="authoring-option"
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <details className="authoring-disclosure">
        <summary>Add references <span className="font-normal text-muted">(optional)</span></summary>
        <div className="mt-3">{sources}</div>
      </details>

    </form>
  );
}
