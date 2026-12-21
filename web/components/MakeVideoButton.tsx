"use client";

import { useActionState } from "react";
import { makeVideo } from "@/app/(app)/lessons/video-actions";

type FormState = { error?: string } | null;

/** Queues the video. The page then shows the video maker's live progress at the top. */
export default function MakeVideoButton({ lessonId, revision, busy, saved, note, rendering }: { lessonId: string; revision: number; busy: boolean; saved: boolean; note?: string; rendering?: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(makeVideo, null);
  return (
    <form action={action} className="media-panel render-action">
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="revision" value={revision} />
      <div className="grid gap-1">
        <p className="text-sm text-muted">
          {busy
            ? rendering ?? "A video is already being made. Watch its progress in the panel at the top of the page."
            : "Find completed versions in Review."}
        </p>
        {note && <p className="text-xs text-muted">{note}</p>}
        {state?.error && <p role="alert" className="media-error">{state.error}</p>}
      </div>
      <div>
        <button type="submit" className="media-button" data-primary="true" disabled={pending || busy || !saved}>{pending ? "Queuing…" : "Make the video"}</button>
      </div>
    </form>
  );
}
