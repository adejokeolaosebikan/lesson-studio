"use client";

import { useReportLessonWork } from "./LessonWork";

import { useActionState, useState } from "react";
import { writeOutline, type FormState } from "@/app/(app)/lessons/actions";
import LengthPace from "@/components/LengthPace";
import SubmitButton from "@/components/SubmitButton";
import { setupSummary } from "@/lib/outline";
import { MAX_SECONDS, MIN_SECONDS, type SpeedId } from "@/lib/timing";

export default function OutlineSetup({ lessonId, title, durationSec: d0, speed: s0 }: { lessonId: string; title: string; durationSec: number; speed: SpeedId }) {
  const [state, action, pending] = useActionState<FormState, FormData>(writeOutline, null);
  useReportLessonWork(pending, "outline", "Writing the outline and script");
  const [durationSec, setDuration] = useState(d0);
  const [speed, setSpeed] = useState<SpeedId>(s0);
  const valid = durationSec >= MIN_SECONDS && durationSec <= MAX_SECONDS;

  return (
    <form action={action} className="grid max-w-2xl gap-6">
      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 2 · Outline &amp; script</p>
        <h2 className="text-2xl font-extrabold">Set up the outline</h2>
        <p className="text-muted">Choose how long the lesson runs and how fast it&apos;s spoken. We write the outline to fit.</p>
      </div>
      <p><strong>Lesson: </strong>{title}</p>

      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="durationSec" value={durationSec} />
      <input type="hidden" name="speed" value={speed} />
      <LengthPace durationSec={durationSec} speed={speed} onDuration={setDuration} onSpeed={setSpeed} disabled={pending} />

      <p className="text-sm text-muted">
        {valid ? setupSummary({ durationSec, speed }) : `Pick a length between ${MIN_SECONDS} and ${MAX_SECONDS} seconds.`}
      </p>
      {state?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{state.error}</p>}
      <div className="flex justify-end">
        <SubmitButton pending={pending} pendingText="Writing your outline…" disabled={!valid}>Write outline and script</SubmitButton>
      </div>
    </form>
  );
}
