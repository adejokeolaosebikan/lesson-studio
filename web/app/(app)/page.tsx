import { Suspense } from "react";
import Link from "next/link";
import FirstVisit from "@/components/FirstVisit";

import { HomeLessons } from "@/components/MyLessons";
import { loadLessons } from "@/lib/lessons";
import { displayName, getSession } from "@/lib/supabase/server";
import { draftReviews } from "@/lib/draft-reviews";
import { NeedsReview, SharedWithMe } from "@/components/SharedAndReview";
import { loadNeedsReview } from "@/lib/sharing-data";

async function Home() {
  const [{ user, profile }, lessons] = await Promise.all([getSession(), loadLessons()]);
  const name = displayName(profile, user?.email);
  const [drafts, needsReview] = await Promise.all([draftReviews(true).then((d) => d ?? []), user ? loadNeedsReview(user.id) : []]);
  const first = lessons.length === 0;

  return (
    <>
      <header className="library-title">
        <h1>{first ? "Welcome" : "Welcome back"}, {name}</h1>
        {!first && <p>{lessons.length} {lessons.length === 1 ? "lesson" : "lessons"} in your workspace</p>}
      </header>

      <NeedsReview items={needsReview} />
      {drafts.length > 0 && <section className="grid gap-2">
        <h2 className="text-lg font-bold">Shared with you for review</h2>
        {drafts.map(d => <Link key={d.id} href={`/drafts/${d.id}`}
          className="rounded-lg border border-line p-4 font-semibold text-blue hover:bg-blue-soft [overflow-wrap:anywhere]">{d.title}</Link>)}
      </section>}
      {first && user && <SharedWithMe userId={user.id} />}
      {first ? (
        <FirstVisit videosPerDay={profile?.daily_render_limit ?? 3} />
      ) : (
        <>
          <HomeLessons lessons={lessons} />
          {user && <SharedWithMe userId={user.id} />}
        </>
      )}
    </>
  );
}

export default function Dashboard() {
  return (
    <div className="library">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-blue-soft" />}>
        <Home />
      </Suspense>
    </div>
  );
}
