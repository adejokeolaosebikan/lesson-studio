"use client";

import { useActionState } from "react";
import { Download } from "lucide-react";
import { approveVideoById, clearApproval, deleteVideo } from "@/app/(app)/lessons/video-actions";
import SubmitButton from "@/components/SubmitButton";

type FormState = { error?: string } | null;

/**
 * The buttons on one video in the library: approve it (or remove its approval), download it, delete it.
 * Deleting asks first, because it can't be undone, and the approved video can't be deleted at all.
 */
export default function VideoCardActions({ approvedId, shared, lessonId, videoId, approved, downloadUrl, canApprove, canDelete }: { canApprove: boolean; canDelete: boolean; approvedId: string | null; shared?: string; lessonId: string; videoId: string; approved: boolean; downloadUrl: string }) {
  const [approveState, approve, approving] = useActionState<FormState, FormData>(approveVideoById, null);
  const [clearState, clear, clearing] = useActionState<FormState, FormData>(clearApproval, null);
  const [deleteState, remove, deleting] = useActionState<FormState, FormData>(deleteVideo, null);
  const busy = approving || clearing || deleting;
  const error = approveState?.error ?? clearState?.error ?? deleteState?.error;

  return (
    <div className="grid gap-2">
      <div className="media-toolbar">
        {!canApprove ? null : approved ? (
          <form action={clear}>
            <input type="hidden" name="videoId" value={videoId} />
            <input type="hidden" name="lessonId" value={lessonId} />
            <SubmitButton variant="ghost" pending={clearing} pendingText="Removing…" disabled={busy}>Remove approval</SubmitButton>
          </form>
        ) : (
          <form action={approve}>
            <input type="hidden" name="lessonId" value={lessonId} />
            <input type="hidden" name="videoId" value={videoId} />
            <input type="hidden" name="approvedId" value={approvedId ?? ""} />
            <SubmitButton pending={approving} pendingText="Approving…" disabled={busy || !!shared}>Approve video</SubmitButton>
          </form>
        )}
        <a href={downloadUrl} className="media-button"><Download size={16} aria-hidden /> Download MP4</a>
        {canDelete && <form
          action={remove}
          onSubmit={(e) => { if (!window.confirm("Delete this video and its file? This can't be undone.")) e.preventDefault(); }}
          className="sm:ms-auto"
        >
          <input type="hidden" name="lessonId" value={lessonId} />
          <input type="hidden" name="videoId" value={videoId} />
          <button
            type="submit" disabled={busy || approved || !!shared}
            title={approved ? "This is your approved video. Approve a different one, or remove the approval, before deleting it." : undefined}
            className="media-button" data-danger="true"
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        </form>}
      </div>
      {shared && <p className="text-xs text-muted">End the draft review before approving or deleting this video.</p>}
      {approved && canDelete && <p className="text-xs text-muted">To delete this video, approve a different one first, or remove the approval.</p>}
      {error && <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p>}
    </div>
  );
}
