"use client";

import { DURATIONS, MAX_SECONDS, MIN_SECONDS, SPEEDS, fmt, type SpeedId } from "@/lib/timing";

const seg = (on: boolean) =>
  `min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold transition ${on ? "border-blue bg-blue text-[var(--on-blue)]" : "border-line bg-[var(--surface)] hover:bg-blue-soft"}`;

/** Length and speaking pace pickers, shared by the setup screen and the editor's "change length" section. */
export default function LengthPace({
  durationSec, speed, onDuration, onSpeed, disabled,
}: { durationSec: number; speed: SpeedId; onDuration: (n: number) => void; onSpeed: (s: SpeedId) => void; disabled?: boolean }) {
  const custom = !(DURATIONS as readonly number[]).includes(durationSec);
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <span className="text-sm font-semibold">Length</span>
        <div role="group" aria-label="Length" className="flex flex-wrap gap-2">
          {DURATIONS.map((d) => (
            <button key={d} type="button" disabled={disabled} aria-pressed={durationSec === d} onClick={() => onDuration(d)} className={seg(durationSec === d) + " tabular-nums"}>
              {fmt(d)}
            </button>
          ))}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm text-muted">
          Or exactly
          <input
            type="number" min={MIN_SECONDS} max={MAX_SECONDS} step={5} value={durationSec} disabled={disabled} aria-label="Length in seconds"
            onChange={(e) => onDuration(Math.round(Number(e.target.value)) || MIN_SECONDS)}
            className="w-24 rounded-xl border border-line px-3 py-2 text-ink outline-none focus:border-blue"
          />
          seconds {custom && <strong className="tabular-nums text-ink">({fmt(durationSec)})</strong>}
        </label>
      </div>

      <div className="grid gap-2">
        <span className="text-sm font-semibold">Speaking pace <span className="font-normal text-muted">Faster fits more words into the same length.</span></span>
        <div role="group" aria-label="Speaking pace" className="flex flex-wrap gap-2">
          {SPEEDS.map((s) => (
            <button key={s.id} type="button" disabled={disabled} aria-pressed={speed === s.id} onClick={() => onSpeed(s.id)} className={seg(speed === s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
