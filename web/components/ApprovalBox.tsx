"use client";

import { useActionState } from "react";
import { decideApproval, requestApproval, withdrawApproval } from "@/app/(app)/lessons/sharing-actions";
import SubmitButton from "@/components/SubmitButton";
import type { Role } from "@/lib/lesson-roles";
import type { ApprovalRequest } from "@/lib/sharing-data";

type FormState = { error?: string } | null;
const err = "rounded-xl bg-[#3e252a] px-4 py-3 text-sm text-[#ffc4cd]";

/**
 * Approval for one video. The owner approves directly (the buttons beside the video) and answers requests here. An editor asks
 * the owner, with an optional note, and sees the answer, including the owner's reason when it was not approved.
 * `stale` = the script or slides changed after this video was made: a warning only, it never blocks a decision.
 */
export default function ApprovalBox({ lessonId, videoId, role, userId, approvedId, pending, answered, anotherPending, requesterName, stale, approved }: {
  lessonId: string; videoId: string; role: Role; userId: string; approvedId: string | null; approved: boolean; stale: boolean;
  pending: ApprovalRequest | null; answered: ApprovalRequest | null; anotherPending: boolean; requesterName: string;
}) {
  const [askState, ask, asking] = useActionState<FormState, FormData>(requestApproval, null);
  const [pullState, pull, pulling] = useActionState<FormState, FormData>(withdrawApproval, null);
  const [decideState, decide, deciding] = useActionState<FormState, FormData>(decideApproval, null);

  if (approved) return null;

  if (pending) {
    const mine = pending.requested_by === userId;
    return (
      <div className="grid gap-3 rounded-xl border border-[#725638] bg-[#32271d] p-4 text-sm" role="group" aria-label="Approval request">
        <p><strong>{mine ? "You asked the owner to approve this video." : `${requesterName} asks you to approve this video.`}</strong>
          {pending.message ? <> “{pending.message}”</> : null}</p>
        {stale && <p className="text-[#ffdda4]">The script or slides changed after this video was made. You can still approve or reject it.</p>}
        {role === "owner" && (
          <form action={decide} className="grid gap-2">
            <input type="hidden" name="lessonId" value={lessonId} />
            <input type="hidden" name="requestId" value={pending.id} />
            <input type="hidden" name="approvedId" value={approvedId ?? ""} />
            <label className="grid gap-1 text-xs font-semibold">Your note (required if you do not approve)
              <textarea name="note" rows={2} maxLength={1000} className="rounded-xl border border-line px-3 py-2 text-sm font-normal" placeholder="For example: the intro is still too long" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button name="decision" value="approve" disabled={deciding} className="rounded-xl bg-blue px-5 py-2.5 text-sm font-bold text-[var(--on-blue)] hover:bg-blue-deep disabled:opacity-60">Approve this video</button>
              <button name="decision" value="reject" disabled={deciding} className="rounded-xl border border-line px-5 py-2.5 text-sm font-bold hover:bg-blue-soft disabled:opacity-60">Do not approve</button>
            </div>
            {decideState?.error && <p role="alert" className={err}>{decideState.error}</p>}
          </form>
        )}
        {mine && (
          <form action={pull}>
            <input type="hidden" name="lessonId" value={lessonId} />
            <input type="hidden" name="requestId" value={pending.id} />
            <SubmitButton variant="ghost" pending={pulling} pendingText="Withdrawing…">Withdraw my request</SubmitButton>
            {pullState?.error && <p role="alert" className={`${err} mt-2`}>{pullState.error}</p>}
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      {answered?.state === "rejected" && (
        <p className="rounded-xl bg-[#3e252a] px-4 py-3 text-sm text-[#ffc4cd]"><strong>Not approved by the owner.</strong> {answered.decision_note}</p>
      )}
      {role === "editor" && (
        anotherPending ? <p className="text-xs text-muted">Another video is waiting for the owner&apos;s answer. Only one request can be open at a time.</p> : (
          <form action={ask} className="grid gap-2">
            <input type="hidden" name="lessonId" value={lessonId} />
            <input type="hidden" name="videoId" value={videoId} />
            <label className="grid gap-1 text-xs font-semibold">Note for the owner (optional)
              <input name="message" maxLength={1000} className="rounded-xl border border-line px-3 py-2 text-sm font-normal" placeholder="Why this one is ready" />
            </label>
            <div><SubmitButton variant="ghost" pending={asking} pendingText="Asking…">Ask the owner to approve</SubmitButton></div>
            {askState?.error && <p role="alert" className={err}>{askState.error}</p>}
          </form>
        )
      )}
    </div>
  );
}
