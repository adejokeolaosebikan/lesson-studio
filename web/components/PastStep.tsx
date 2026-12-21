import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import type { IdeaState, LessonRow } from "@/lib/lesson-view";
import { referenceNames } from "@/lib/references";

/**
 * The approved idea, shown as it was chosen. It is the only step that is read-only once passed: everything else in the
 * lesson (outline, slides, videos) is built on the idea, so changing it would quietly change all of that. Every other
 * step can be reopened and edited from the stepper.
 */
export default function PastStep({ row, continueHref }: { row: LessonRow; continueHref: string }) {
  const idea = (row.idea ?? {}) as Partial<IdeaState>;
  const chosen = idea.chosen ?? (idea.approvedProposal ? idea.proposals?.findIndex((p) => p.title === idea.approvedProposal?.title) : -1);
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-[var(--surface)] px-4 py-3 text-sm">
        <Lock size={16} aria-hidden className="shrink-0" />
        <span><strong>The approved idea is fixed.</strong> Your outline, slides and videos are all built on it. To try a different idea, start a new lesson.</span>
        <Link href={continueHref} className="ml-auto inline-flex items-center gap-1 font-semibold text-blue hover:underline">
          Back to the current step <ArrowRight size={16} aria-hidden />
        </Link>
      </div>

      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 1 · Idea</p>
        <h2 className="text-2xl font-extrabold">The idea you chose</h2>
      </div>

      <div className="grid gap-4">
        <div className="grid gap-1 rounded-xl border border-line bg-[var(--surface)] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Your brief</p>
          <p className="[overflow-wrap:anywhere]">{idea.prompt ?? row.title}</p>
          {idea.sources && <p className="mt-2 text-sm text-muted [overflow-wrap:anywhere]">{referenceNames(idea.sources).length ? `References: ${referenceNames(idea.sources).join(", ")}` : "Used the text you added"}</p>}
        </div>
        <div className="grid gap-3" aria-label="The ideas that were suggested">
          {(idea.proposals ?? []).map((p, i) => {
            const picked = i === chosen;
            return (
              <div key={i} className={`grid gap-1 rounded-xl border p-5 ${picked ? "border-blue bg-blue-soft" : "border-line bg-[var(--surface)] opacity-70"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold">{p.title}</h3>
                  {picked && <span className="rounded-full bg-blue px-2.5 py-0.5 text-xs font-semibold text-[var(--on-blue)]">You approved this</span>}
                </div>
                <p>“{p.hook}”</p>
                <p className="text-sm text-muted">{p.objective}</p>
                <p className="text-sm text-muted">For: {p.audience}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
