import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { TopBar } from "@/components/ui";
import { HomeLessons } from "@/components/MyLessons";
import { displayName, getSession } from "@/lib/supabase/server";

async function Greeting() {
  const { user, profile } = await getSession();
  const name = displayName(profile, user?.email);
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-blue text-lg font-bold text-white" aria-hidden>
        {name.charAt(0).toUpperCase()}
      </span>
      <div>
        <p className="text-xs text-muted">Welcome back</p>
        <h1 className="text-xl font-extrabold">{name}</h1>
      </div>
    </div>
  );
}

export default function Dashboard() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <header className="flex items-start justify-between gap-4">
        <Suspense fallback={<div className="h-12 w-48 animate-pulse rounded-full bg-blue-soft" />}>
          <Greeting />
        </Suspense>
        <TopBar />
      </header>

      <section className="flex flex-col gap-4 rounded-3xl bg-blue-soft p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold">Make your next lesson</h2>
          <p className="text-sm text-muted">Describe a topic and get three lesson ideas.</p>
        </div>
        <Link
          href="/new"
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-blue px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-deep"
        >
          <Plus size={18} /> New lesson
        </Link>
      </section>

      <Suspense fallback={<div className="h-40 animate-pulse rounded-3xl bg-blue-soft" />}>
        <HomeLessons />
      </Suspense>
    </div>
  );
}
