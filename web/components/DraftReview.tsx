"use client";

import Link from "next/link";
import { Clock3, MessageSquare } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { reviewAction } from "@/app/(app)/drafts/actions";
import { fmt } from "@/lib/timing";

export function ShareDraft({ id, reviewer }: { id: string; reviewer?: { email: string; review: string } }) {
  const [error, action, busy] = useActionState(reviewAction, null);
  return (
    <details className="media-disclosure">
      <summary className="media-summary"><MessageSquare size={16} aria-hidden />{reviewer ? "Manage draft review" : "Share draft"}</summary>
      <form action={action} className="media-disclosure-body text-sm" onSubmit={e => {
        if (reviewer && !confirm("End this review and permanently delete its comments?")) e.preventDefault();
      }}>
        <input type="hidden" name="video" value={id} />
        <input type="hidden" name="action" value={reviewer ? "close" : "share"} />
        {reviewer ? <>
          <input type="hidden" name="review" value={reviewer.review} />
          <p className="[overflow-wrap:anywhere]">Shared with {reviewer.email}. Ending review deletes comments. Existing playback links can work for up to 15 more minutes and downloaded copies remain.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href={`/drafts/${id}`} className="font-bold text-blue underline">Open comments</Link>
            <button className="media-button" disabled={busy}>End review</button>
          </div>
        </> : <>
          <p>One Studio account can watch and comment on this video from Home. They can save a copy. Your other videos and lesson files stay private. No email is sent.</p>
          <div className="flex flex-wrap gap-2">
            <input name="email" aria-label="Reviewer email" className="media-input basis-52 flex-1" type="email" placeholder="Reviewer’s Studio email" required maxLength={254} />
            <button className="media-button" disabled={busy}>Share for review</button>
          </div>
        </>}
        {error && <p role="alert" className="media-error">{error}</p>}
      </form>
    </details>
  );
}

type Note = { id: string; mine: boolean; seconds: number; note: string };

export function ReviewRoom({ id, review, url, notes }: { id: string; review: string; url: string; notes: Note[] }) {
  const [error, action, busy] = useActionState(reviewAction, null);
  const player = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const router = useRouter();
  return (
    <div className="media-review-room">
      <video ref={player} controls playsInline src={url} className="media-screen aspect-video" preload="metadata" aria-label="Draft video"
        onTimeUpdate={e => setTime(Math.floor(e.currentTarget.currentTime))} />
      <section className="media-panel media-review" aria-label="Review comments">
        <div className="media-toolbar">
          <h2 className="me-auto text-base font-bold">Comments</h2>
          <button type="button" className="media-button" onClick={() => router.refresh()}>Refresh comments</button>
        </div>
        <form action={action} className="grid gap-3">
          <input type="hidden" name="review" value={review} />
          <input type="hidden" name="action" value="comment" />
          <input type="hidden" name="video" value={id} />
          <input type="hidden" name="seconds" value={time} />
          <label className="media-field">Comment at {fmt(time)}
            <textarea name="note" required maxLength={1000} onFocus={() => player.current?.pause()} rows={3} />
          </label>
          {error && <p role="alert" className="media-error">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} className="media-button" data-primary="true">{busy ? "Adding…" : "Add comment"}</button>
          </div>
        </form>
        <p className="text-sm text-muted">Comments are visible to both of you until the author ends the review.</p>
        {notes.length === 0 && <p className="border-t border-line pt-3 text-sm text-muted">No comments yet.</p>}
        <ol className="divide-y divide-line">
          {notes.map(n => <li key={n.id} className="grid gap-1 py-3">
            <button type="button" className="media-button w-fit" aria-label={`Jump to ${fmt(n.seconds)}. Comment by ${n.mine ? "you" : "collaborator"}`} onClick={() => {
              if (player.current) { player.current.pause(); player.current.currentTime = n.seconds; }
            }}><Clock3 size={14} aria-hidden /> {fmt(n.seconds)} · {n.mine ? "You" : "Collaborator"}</button>
            <p className="review-note text-sm">{n.note}</p>
          </li>)}
        </ol>
      </section>
    </div>
  );
}
