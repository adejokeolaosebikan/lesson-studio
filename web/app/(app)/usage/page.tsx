import { USAGE } from "@/lib/data";
import { Progress, TopBar } from "@/components/ui";

export default function Usage() {
  const todayPct = Math.round((USAGE.rendersToday / USAGE.dailyLimit) * 100);
  return (
    <div className="grid max-w-2xl gap-6">
      <TopBar back="/" />
      <h1 className="text-3xl font-extrabold">Your usage</h1>

      <section className="rounded-3xl bg-blue p-6 text-white">
        <p className="text-sm text-white/80">Videos today</p>
        <p className="text-4xl font-extrabold">
          {USAGE.rendersToday} <span className="text-xl font-semibold text-white/70">of {USAGE.dailyLimit}</span>
        </p>
        <div className="mt-4">
          <Progress pct={todayPct} onBlue />
        </div>
        <p className="mt-2 text-xs text-white/80">Resets at midnight. Only finished videos count.</p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-3xl border border-line p-5 card-shadow">
          <p className="text-sm text-muted">Videos this month</p>
          <p className="text-3xl font-extrabold">{USAGE.videosThisMonth}</p>
        </div>
        <div className="rounded-3xl border border-line p-5 card-shadow">
          <p className="text-sm text-muted">Kept for</p>
          <p className="text-3xl font-extrabold">{USAGE.retentionDays} days</p>
          <p className="text-xs text-muted">Download or export to Drive to keep a video longer.</p>
        </div>
      </div>
    </div>
  );
}
