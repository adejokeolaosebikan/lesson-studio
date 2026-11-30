import Link from "next/link";
import { Check, Info, PenLine, TriangleAlert } from "lucide-react";
import { STEPS, type StepKey } from "@/lib/data";
import { agoLabel, tookLabel, type NowKind, type StepState } from "@/lib/lesson-steps";
import type { LessonStatusView } from "@/lib/lessons";

// Always visible at the top of a lesson: the six steps and their state, one plain sentence about what is
// happening right now, and a log of what has happened. Nothing here is a guess: every line comes from a record.

const BANNER: Record<NowKind, { box: string; icon: "spin" | "pen" | "warn" | "info"; label: string }> = {
  working: { box: "border-blue bg-blue-soft", icon: "spin", label: "Working" },
  "your-turn": { box: "border-blue/40 bg-blue-soft/60", icon: "pen", label: "Your turn" },
  stalled: { box: "border-[#e9b95c] bg-[#fff2d6]", icon: "warn", label: "Interrupted" },
  error: { box: "border-[#e9a39b] bg-[#fde8e6]", icon: "warn", label: "Needs attention" },
  blocked: { box: "border-line bg-[#f1f3f7]", icon: "info", label: "Not available yet" },
  waiting: { box: "border-[#e9b95c] bg-[#fff2d6]", icon: "spin", label: "Waiting" },
  done: { box: "border-[#9fd9b9] bg-[#e3f5ec]", icon: "info", label: "Finished" },
};

const STEP_DOT: Record<StepState, string> = {
  done: "bg-[#e3f5ec] text-[#1f9d63]",
  now: "bg-blue text-white",
  todo: "bg-blue-soft text-muted",
  soon: "border border-dashed border-line bg-white text-muted",
};

function Icon({ kind, className = "" }: { kind: (typeof BANNER)[NowKind]["icon"]; className?: string }) {
  if (kind === "spin") return <span aria-hidden className={`h-5 w-5 animate-spin rounded-full border-[3px] border-blue border-t-transparent ${className}`} />;
  const I = kind === "pen" ? PenLine : kind === "warn" ? TriangleAlert : Info;
  return <I aria-hidden size={20} className={className} />;
}

const DOT: Record<"working" | "done" | "error", string> = { working: "bg-blue animate-pulse", done: "bg-[#1f9d63]", error: "bg-[#b0281f]" };

type Props = LessonStatusView & {
  /** With these, every step the lesson has reached opens (`?step=key`); the current step links back to the plain page. */
  lessonId?: string;
  current?: StepKey;
  /** The finished step being looked at right now, if any. */
  viewing?: StepKey | null;
};

export default function LessonStatus({ steps, now, activities, logAvailable, nowMs, lessonId, current, viewing = null }: Props) {
  const b = BANNER[now.kind];
  const latest = activities[0];
  const base = lessonId ? `/lessons/${lessonId}` : null;

  return (
    <section aria-label="Lesson progress" className="grid gap-4 rounded-3xl border border-line bg-white p-4 sm:p-5">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {steps.map((s, i) => {
          const isCurrent = s.key === current;
          // Only a finished step, or the one you are on, is a link. Steps not reached yet have nothing to show.
          const href = base && s.reachable ? (isCurrent ? base : `${base}?step=${s.key}`) : null;
          const selected = viewing ? s.key === viewing : current ? isCurrent : s.state === "now";
          const inner = (
            <>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${STEP_DOT[s.state]}`}>
                {s.state === "done" ? <Check size={16} aria-hidden /> : i + 1}
              </span>
              <span className="min-w-0 leading-tight">
                <span className={`block text-sm font-bold ${s.state === "soon" ? "text-muted" : ""}`}>{s.label}</span>
                <span className={`block text-xs ${s.state === "now" ? "font-semibold text-blue" : "text-muted"}`}>
                  {href && !isCurrent ? (s.state === "done" ? "Done · open" : "Open") : s.status}
                </span>
              </span>
            </>
          );
          const cls = `flex items-center gap-3 rounded-2xl p-2.5 ${selected ? "bg-blue-soft" : ""}`;
          return (
            <li key={s.key}>
              {href ? (
                <Link href={href} aria-current={selected ? "step" : undefined} className={`${cls} transition-colors hover:bg-blue-soft focus-visible:outline-2 focus-visible:outline-blue`}>
                  {inner}
                </Link>
              ) : (
                <div aria-current={selected ? "step" : undefined} className={`${cls} opacity-70`} title={base ? "Finish the earlier steps first." : undefined}>{inner}</div>
              )}
            </li>
          );
        })}
      </ol>

      {viewing && base && current && (
        <p className="rounded-2xl bg-[#f1f3f7] px-4 py-3 text-sm">
          You&apos;re looking at <strong>{STEPS.find((x) => x.key === viewing)?.label}</strong>. Your lesson is at <strong>{STEPS.find((x) => x.key === current)?.label}</strong>.{" "}
          <Link href={base} className="font-semibold text-blue hover:underline">Go to {STEPS.find((x) => x.key === current)?.label}</Link>
        </p>
      )}

      <div role="status" aria-live="polite" className={`flex gap-3 rounded-2xl border p-4 ${b.box}`}>
        <Icon kind={b.icon} className="mt-0.5 shrink-0 text-ink" />
        <div className="grid gap-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{b.label}</p>
          <p className="font-bold">{now.title}</p>
          <p className="text-sm text-ink/80">{now.detail}</p>
          {now.progress !== undefined && (
            <div className="mt-1.5 grid gap-1">
              <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(now.progress * 100)} className="h-2 overflow-hidden rounded-full bg-white/80">
                <div className="h-full rounded-full bg-blue transition-[width] duration-500" style={{ width: `${Math.round(now.progress * 100)}%` }} />
              </div>
              <span className="text-xs font-semibold tabular-nums text-muted">{Math.round(now.progress * 100)}%</span>
            </div>
          )}
          {now.command && (
            <p className="mt-1 text-sm">
              Start it by double-clicking <code className="rounded-md bg-white px-1.5 py-0.5 font-semibold [overflow-wrap:anywhere]">{now.command}</code> in the project folder, and leave its window open.
            </p>
          )}
        </div>
      </div>

      {!logAvailable ? (
        <p className="rounded-2xl bg-[#fff2d6] px-4 py-3 text-sm text-[#8e5b00]">
          The activity log isn&apos;t set up yet. Run <code className="font-semibold">supabase/migrations/0003_events.sql</code> in the Supabase SQL Editor to see what has happened on this lesson.
        </p>
      ) : (
        <details className="group text-sm">
          <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
            <span>Activity log ({activities.length})</span>
            {latest && (
              <span className="font-normal text-muted [overflow-wrap:anywhere]">
                Latest: {latest.label} · {agoLabel(latest.created_at, nowMs)}
              </span>
            )}
          </summary>
          {activities.length === 0 ? (
            <p className="mt-3 text-muted">Nothing has happened on this lesson yet.</p>
          ) : (
            <ul className="mt-3 grid gap-2.5">
              {activities.map((a) => (
                <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                  <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 rounded-full ${DOT[a.state]}`} />
                  <div className="grid gap-0.5">
                    <p>
                      <span className="font-semibold">{a.label}</span>
                      <span className="text-muted"> · {a.state === "working" ? "running" : a.state === "error" ? "failed" : "done"}
                        {tookLabel(a) ? ` in ${tookLabel(a)}` : ""} · {agoLabel(a.created_at, nowMs)}</span>
                    </p>
                    {a.message && <p className={`[overflow-wrap:anywhere] ${a.state === "error" ? "text-[#b0281f]" : "text-muted"}`}>{a.message}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </section>
  );
}
