"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/(app)/lessons/actions";
import { reopenSlides } from "@/app/(app)/lessons/slide-actions";
import SubmitButton from "@/components/SubmitButton";

/**
 * "Edit slides again". When it isn't allowed, `reason` says why in plain words instead of showing a dead button.
 * (The server checks the same rules, so this is explanation, not the only protection.)
 */
export default function ReopenSlidesButton({ lessonId, reason }: { lessonId: string; reason: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(reopenSlides, null);

  if (reason) return <p className="rounded-2xl bg-[#f1f3f7] px-4 py-3 text-sm text-ink/80"><strong>Editing the slides again isn&apos;t available.</strong> {reason}</p>;

  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="lessonId" value={lessonId} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="ghost" pending={pending} pendingText="Opening the slides…">Edit slides again</SubmitButton>
        <span className="text-xs text-muted">Your slides stay as they are. You&apos;ll approve them again when you&apos;re done.</span>
      </div>
      {state?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{state.error}</p>}
    </form>
  );
}
