import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireApproval } from "@/lib/config";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";

/** Shows the page only to a signed-in user who isn't suspended (and, when approval is required, is approved). */
export default async function Gate({ children }: { children: ReactNode }) {
  if (!isConfigured()) return <Note title="Connect Supabase to continue">Paste your project URL and publishable key into <code className="font-semibold">web/.env.local</code>, then restart the dev server.</Note>;

  const { user, profile } = await getSession();
  if (!user) redirect("/login");

  // Signed in but no readable profile: a setup problem, not a pending approval. Say so instead of hiding it.
  if (!profile) {
    return (
      <Note title="Couldn't load your profile">
        The database refused the request. Run <code className="font-semibold">supabase/migrations/0001_init.sql</code> and then{" "}
        <code className="font-semibold">0002_grants.sql</code> in the Supabase SQL Editor, then reload.
      </Note>
    );
  }
  if (profile.suspended || (requireApproval() && !profile.approved)) redirect("/pending");
  return <>{children}</>;
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid max-w-xl gap-3 rounded-3xl bg-blue-soft p-6">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <p className="text-muted">{children}</p>
    </div>
  );
}
