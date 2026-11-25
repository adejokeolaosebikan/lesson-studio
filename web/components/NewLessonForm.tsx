"use client";

import { useActionState } from "react";
import { createLesson, type FormState } from "@/app/(app)/lessons/actions";
import SubmitButton from "@/components/SubmitButton";

const box = "rounded-2xl border border-line p-4 font-normal outline-none focus:border-blue";

export default function NewLessonForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createLesson, null);
  return (
    <form action={action} className="grid gap-6">
      <label className="grid gap-2 text-sm font-semibold">
        Your idea
        <textarea
          name="prompt" rows={4} required maxLength={2000} disabled={pending}
          placeholder="Example: How new team leads can give feedback that actually lands" className={box}
        />
      </label>

      <label className="grid gap-2 text-sm font-semibold">
        <span>Sources <span className="font-normal text-muted">(optional)</span></span>
        <textarea
          name="sources" rows={3} maxLength={4000} disabled={pending}
          placeholder={"Links or pasted text, one per line.\nThe lesson will only use what they say."} className={box}
        />
      </label>

      {state?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{state.error}</p>}

      <div>
        <SubmitButton pending={pending} pendingText="Thinking up ideas…">Suggest ideas</SubmitButton>
      </div>
    </form>
  );
}
