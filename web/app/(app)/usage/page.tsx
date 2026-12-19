import { Suspense } from "react";
import { Progress, TopBar } from "@/components/ui";
import { loadUsage } from "@/lib/usage";

// Real numbers from your own records: videos queued or finished today (the daily limit counts the same ones) and
// videos made this month. Videos are kept for 90 days.
async function Numbers() {
  const usage = await loadUsage();
  if (!usage) return <p className="text-muted">Sign in to see your usage.</p>;
  return (
    <>
      <section className="rounded-3xl bg-blue p-6 text-white">
        <p className="text-sm text-white">Videos today</p>
        <p className="text-4xl font-extrabold">
          {usage.today} <span className="text-xl font-semibold text-white">of {usage.limit}</span>
        </p>
        <div className="mt-4"><Progress label="Daily video allowance used" pct={usage.pct} onBlue /></div>
        <p className="mt-2 text-xs text-white">
          {usage.left === 0 ? "You've used today's videos." : `${usage.left} left today.`} Resets at midnight UTC. Failed videos don&apos;t count.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-3xl border border-line p-5 card-shadow">
          <p className="text-sm text-muted">Videos this month</p>
          <p className="text-3xl font-extrabold">{usage.thisMonth}</p>
        </div>
        <div className="rounded-3xl border border-line p-5 card-shadow">
          <p className="text-sm text-muted">Kept for</p>
          <p className="text-3xl font-extrabold">90 days</p>
          <p className="text-xs text-muted">Download a video to keep it longer.</p>
        </div>
      </div>
    </>
  );
}

export default function Usage() {
  return (
    <div className="grid max-w-2xl gap-6">
      <TopBar back="/" />
      <h1 className="text-3xl font-extrabold">Your usage</h1>
      <Suspense fallback={<div className="h-48 animate-pulse rounded-3xl bg-blue-soft" />}>
        <Numbers />
      </Suspense>
    </div>
  );
}
