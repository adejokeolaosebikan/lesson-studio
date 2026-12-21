import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";
import TourAgainButton from "@/components/TourAgainButton";
import Slide from "@/components/slide/Slide";
import { Progress } from "@/components/ui";
import { normalizeSection } from "@/lib/ai/prompts";
import { listTemplates } from "@/lib/templates";
import { DEFAULT_THEME } from "@/lib/theme";
import { loadUsage } from "@/lib/usage";
import { displayName, getSession } from "@/lib/supabase/server";

const COVER = normalizeSection({ design: "cover", heading: "Your brand lesson", points: ["A short subtitle"], narration: "" });

async function Account() {
  const [{ user, profile }, usage, { templates }] = await Promise.all([getSession(), loadUsage(), listTemplates()]);
  const name = displayName(profile, user?.email);
  const template = templates.find((item) => item.isDefault);

  return (
    <>
      <div className="account-panel flex flex-wrap items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-blue-soft text-lg font-bold text-blue" aria-hidden>
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold [overflow-wrap:anywhere]">{name}</p>
          <p className="text-sm text-muted [overflow-wrap:anywhere]">{user?.email}</p>
        </div>
        {profile?.is_admin && <span className="rounded-md border border-line bg-card px-2 py-1 text-xs text-muted">Admin</span>}
      </div>

      <div className="account-preferences">
        <div className="grid min-w-0 content-start gap-4">
          <section className="account-panel grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold">Daily video allowance</h2>
              <Link href="/usage" className="account-button">View usage <ArrowUpRight size={16} aria-hidden /></Link>
            </div>
            {usage ? (
              <>
                <p className="font-semibold tabular-nums">{usage.label}</p>
                <Progress label="Daily video allowance used" pct={usage.pct} />
                <p className="text-sm text-muted">Resets at midnight UTC. Failed videos don&apos;t count.</p>
              </>
            ) : <p className="text-sm text-muted">Sign in to see your usage.</p>}
          </section>

          <section className="account-panel grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold">Writing model</h2>
              <Link href="/profile/writing-model" className="account-button">Choose model <ArrowUpRight size={16} aria-hidden /></Link>
            </div>
            <p className="text-sm text-muted [overflow-wrap:anywhere]">
              {profile?.writing_model ? `${profile.writing_model.provider} · ${profile.writing_model.model}` : "Server default"}
            </p>
          </section>
        </div>

        <section className="account-panel grid min-w-0 content-start gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold">Slide templates</h2>
            <Link href="/templates" className="account-button">Manage templates <ArrowUpRight size={16} aria-hidden /></Link>
          </div>
          <div className="overflow-hidden rounded-lg border border-line"><Slide content={COVER} theme={template?.theme ?? DEFAULT_THEME} /></div>
          <p className="text-sm text-muted [overflow-wrap:anywhere]">
            Default for new lessons <strong className="text-ink">{template?.name ?? "Found42 (built in)"}</strong>
          </p>
        </section>
      </div>

      <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-4">
        <TourAgainButton />
        <form action={signOut}>
          <button className="account-button">Sign out</button>
        </form>
      </div>
    </>
  );
}

export default function Profile() {
  return (
    <div className="account-page max-w-5xl">
      <header className="account-heading">
        <h1>Account</h1>
        <p>Manage your preferences, templates, and video allowance.</p>
      </header>
      <Suspense fallback={<p role="status" className="text-muted">Loading account…</p>}>
        <Account />
      </Suspense>
    </div>
  );
}
