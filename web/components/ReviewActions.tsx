"use client";

import { useActionState } from "react";
import { approveVideo, remakeVideo } from "@/app/(app)/lessons/video-actions";
import SubmitButton from "@/components/SubmitButton";

type FormState = { error?: string } | null;
const err = (s: FormState) => (s?.error ? <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{s.error}</p> : null);

/** The two choices after watching: approve it, or go back and make it again with a different voice or captions. */
export default function ReviewActions({ lessonId }: { lessonId: string }) {
  const [approveState, approve, approving] = useActionState<FormState, FormData>(approveVideo, null);
  const [remakeState, remake, remaking] = useActionState<FormState, FormData>(remakeVideo, null);
  const busy = approving || remaking;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <form action={remake} className="grid content-start gap-2 rounded-3xl border border-line p-5">
        <input type="hidden" name="lessonId" value={lessonId} />
        <h3 className="font-bold">Not quite right?</h3>
        <p className="text-sm text-muted">Go back, pick a different voice or captions, and make it again. This video is kept.</p>
        {err(remakeState)}
        <div><SubmitButton variant="ghost" pending={remaking} pendingText="Going back…" disabled={busy}>Make it again</SubmitButton></div>
      </form>
      <form action={approve} className="grid content-start gap-2 rounded-3xl border border-blue bg-blue-soft/50 p-5">
        <input type="hidden" name="lessonId" value={lessonId} />
        <h3 className="font-bold">Happy with it?</h3>
        <p className="text-sm text-muted">Approve it to finish. You can still watch and download it afterwards.</p>
        {err(approveState)}
        <div><SubmitButton pending={approving} pendingText="Approving…" disabled={busy}>Approve the video</SubmitButton></div>
      </form>
    </div>
  );
}
