import { Suspense } from "react";
import Link from "next/link";
import { TopBar } from "@/components/ui";
import { signOut } from "@/app/(auth)/actions";
import { displayName, getSession } from "@/lib/supabase/server";

async function Account() {
  const { user, profile } = await getSession();
  const name = displayName(profile, user?.email);
  return (
    <>
      <div className="flex items-center gap-4">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-blue text-2xl font-bold text-white" aria-hidden>
          {name.charAt(0).toUpperCase()}
        </span>
        <div>
          <h1 className="text-2xl font-extrabold">{name}</h1>
          <p className="text-sm text-muted">{user?.email}{profile?.is_admin ? " · Admin" : ""}</p>
        </div>
      </div>
      <ul className="grid gap-3">
        <li>
          <Link href="/templates" className="block rounded-2xl border border-line p-4 font-semibold transition hover:bg-blue-soft">Slide templates (logo, colours, fonts)</Link>
        </li>
        {["Account details", "Default voice and captions", "Connected Google Drive"].map((x) => (
          <li key={x} className="rounded-2xl border border-line p-4 font-semibold">
            {x}
          </li>
        ))}
      </ul>
      <form action={signOut}>
        <button className="rounded-2xl border border-line px-5 py-3 text-sm font-bold hover:bg-blue-soft">Sign out</button>
      </form>
    </>
  );
}

export default function Profile() {
  return (
    <div className="grid max-w-2xl gap-6">
      <TopBar back="/" />
      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-blue-soft" />}>
        <Account />
      </Suspense>
    </div>
  );
}
