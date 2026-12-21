import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Progress } from "@/components/ui";
import { loadUsage } from "@/lib/usage";

async function Numbers() {
  const usage = await loadUsage();
  if (!usage) return <p className="text-muted">Sign in to see your usage.</p>;

  return (
    <>
      <section className="account-panel grid gap-4">
        <div>
          <h2 className="font-semibold">Daily video allowance</h2>
          <p className="mt-2 text-3xl font-bold tabular-nums">
            {usage.today} <span className="text-lg font-normal text-muted">of {usage.limit} used</span>
          </p>
        </div>
        <Progress label="Daily video allowance used" pct={usage.pct} />
        <p className="text-sm text-muted">
          {usage.left === 0 ? "You've used today's videos." : `${usage.left} left today.`} Resets at midnight UTC. Failed videos don&apos;t count.
        </p>
      </section>

      <dl className="account-preferences">
        <div className="account-panel">
          <dt className="text-sm text-muted">Videos this month</dt>
          <dd className="mt-2 text-2xl font-bold tabular-nums">{usage.thisMonth}</dd>
        </div>
        <div className="account-panel">
          <dt className="text-sm text-muted">Video retention</dt>
          <dd className="mt-2 text-2xl font-bold tabular-nums">90 days</dd>
          <dd className="mt-1 text-sm text-muted">Download a video to keep it longer.</dd>
        </div>
      </dl>
    </>
  );
}

export default function Usage() {
  return (
    <div className="account-page max-w-3xl">
      <Link href="/profile" className="account-button account-back"><ArrowLeft size={16} aria-hidden /> Account</Link>
      <header className="account-heading"><h1>Usage</h1></header>
      <Suspense fallback={<p role="status" className="text-muted">Loading usage…</p>}>
        <Numbers />
      </Suspense>
    </div>
  );
}
