"use client";

import { Camera, Check } from "lucide-react";
import type { Shot, ShotState, ShotSummary } from "@/lib/shots";

const small = "rounded-xl border border-line bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold transition hover:bg-blue-soft disabled:cursor-not-allowed disabled:opacity-50";

/** Across the top of the editor: how many screenshots the lesson asks for, and which are still missing. Hidden when none are asked for. */
export function ShotChecklist({ summary, onJump }: { summary: ShotSummary; onJump: (slideIndex: number) => void }) {
  if (summary.total === 0) return null;
  const allDone = summary.needed === 0;
  return (
    <section aria-label="Screenshots" className="grid gap-2 rounded-lg border border-line bg-[var(--surface)] px-4 py-3 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        {allDone ? <Check size={16} className="text-[#8bd8b2]" aria-hidden /> : <Camera size={16} className="text-blue" aria-hidden />}
        {allDone ? "All screenshots added" : `Screenshots: ${summary.done} of ${summary.total} added`}
      </p>
      {!allDone && (
        <ul className="grid gap-1">
          {summary.missing.map((m) => (
            <li key={m.index}>
              <button type="button" onClick={() => onJump(m.index)} className="min-h-11 text-left underline-offset-2 hover:underline">
                <span className="font-semibold">Slide {m.index + 1}:</span> {m.capture}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** On a slide that asks for a screenshot: what to capture, what to point at, and the button to add it (or skip it). */
export function ShotCard({ shot, state, busy, uploading, onAdd, canShare, sharing, onShare, onTake, onStopShare, onSkip, onUndoSkip }: {
  shot: Shot; state: ShotState; busy: boolean; uploading: boolean; onAdd: () => void;
  canShare: boolean; sharing: boolean; onShare: () => void; onTake: () => void; onStopShare: () => void;
  onSkip: () => void; onUndoSkip: () => void;
}) {
  if (state === "done" || state === "none") return null;
  if (state === "skipped") {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line px-4 py-2.5 text-sm text-muted">
        <span className="flex-1">You skipped the screenshot for this slide.</span>
        <button type="button" className={small} disabled={busy} onClick={onUndoSkip}>Ask for it again</button>
      </div>
    );
  }
  return (
    <div className="grid gap-3 rounded-xl border-2 border-dashed border-blue bg-blue-soft/50 px-4 py-3" role="group" aria-label="Screenshot needed">
      <div className="grid gap-1 text-sm">
        <p className="flex items-center gap-2 font-semibold"><Camera size={16} className="text-blue" aria-hidden /> Screenshot needed</p>
        <p><span className="text-muted">Capture:</span> {shot.capture}</p>
        {shot.point && <p><span className="text-muted">Point at:</span> {shot.point}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {sharing ? (
          <>
            <button type="button" disabled={busy || uploading} onClick={onTake} className="rounded-xl bg-blue px-4 py-2 text-sm font-semibold text-[var(--on-blue)] transition hover:bg-blue-deep disabled:opacity-60">
              {uploading ? "Adding…" : "Take screenshot"}
            </button>
            <span className="text-xs text-muted">of the tab you are sharing, as it looks now</span>
            <button type="button" className={small} onClick={onStopShare}>Stop sharing</button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy || uploading} onClick={canShare ? onShare : onAdd} className="rounded-xl bg-blue px-4 py-2 text-sm font-semibold text-[var(--on-blue)] transition hover:bg-blue-deep disabled:opacity-60">
              {uploading ? "Adding…" : canShare ? "Capture from a tab" : "Add screenshot"}
            </button>
            {canShare && <button type="button" className={small} disabled={busy || uploading} onClick={onAdd}>Choose a file</button>}
            <span className="text-xs text-muted">or take one and press Ctrl+V</span>
          </>
        )}
        <span className="flex-1" />
        <button type="button" className={small} disabled={busy} onClick={onSkip}>Skip</button>
      </div>
    </div>
  );
}
