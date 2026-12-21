"use client";

import { useActionState } from "react";
import { inviteToLesson, removeFromLesson } from "@/app/(app)/lessons/sharing-actions";
import SubmitButton from "@/components/SubmitButton";
import { roleLabel, type Role } from "@/lib/lesson-roles";
import type { Person } from "@/lib/lesson-access";
import type { Invite } from "@/lib/sharing-data";

type FormState = { error?: string; ok?: string } | null;
const small = "rounded-xl border border-line px-3 py-1.5 text-xs font-semibold transition hover:bg-blue-soft disabled:opacity-60";

function RemoveButton({ lessonId, userId, email, label }: { lessonId: string; userId?: string; email?: string; label: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(removeFromLesson, null);
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(`${label}?`)) e.preventDefault(); }} className="inline">
      <input type="hidden" name="lessonId" value={lessonId} />
      {userId && <input type="hidden" name="userId" value={userId} />}
      {email && <input type="hidden" name="email" value={email} />}
      <button type="submit" disabled={pending} className={small}>{pending ? "Removing…" : label.split(" ")[0]}</button>
      {state?.error && <span role="alert" className="ml-2 text-xs text-[#b0281f]">{state.error}</span>}
    </form>
  );
}

/**
 * Who can work on this lesson. The owner invites people by exact email (as Editor or Can view) and removes them. Everyone else
 * sees who is on the lesson and can leave it. Editors make videos on THEIR OWN daily limit.
 */
export default function ShareLesson({ lessonId, role, userId, people, invites }: { lessonId: string; role: Role; userId: string; people: Person[]; invites: Invite[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(inviteToLesson, null);
  const owner = people.find((p) => p.role === "owner");
  const others = people.filter((p) => p.role !== "owner");
  const summary = role === "owner"
    ? (others.length + invites.length ? `Shared with ${others.length + invites.length}` : "Share")
    : `Shared by ${owner?.name ?? "the owner"} · you can ${role === "editor" ? "edit" : "view"}`;

  return (
    <details className="rounded-2xl border border-line bg-white px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">{summary}</summary>
      <div className="mt-3 grid gap-3">
        <ul className="grid gap-2" aria-label="People on this lesson">
          {people.map((p) => (
            <li key={p.user_id} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{p.name}{p.user_id === userId ? " (you)" : ""}</span>
              <span className="rounded-full bg-blue-soft px-2 py-0.5 text-xs font-semibold text-blue">{roleLabel(p.role)}</span>
              {p.email && p.role !== "owner" && <span className="text-xs text-muted">{p.email}</span>}
              {role === "owner" && p.role !== "owner" && <RemoveButton lessonId={lessonId} userId={p.user_id} label="Remove from this lesson" />}
              {role !== "owner" && p.user_id === userId && <RemoveButton lessonId={lessonId} userId={p.user_id} label="Leave this lesson" />}
            </li>
          ))}
          {invites.map((i) => (
            <li key={i.email} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{i.email}</span>
              <span className="rounded-full bg-[#fff2d6] px-2 py-0.5 text-xs font-semibold text-[#8e5b00]">Waiting for them to sign up · {roleLabel(i.role)}</span>
              <RemoveButton lessonId={lessonId} email={i.email} label="Cancel this invitation" />
            </li>
          ))}
        </ul>

        {role === "owner" && (
          <form action={action} className="grid gap-2">
            <input type="hidden" name="lessonId" value={lessonId} />
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs font-semibold">Email address
                <input name="email" type="email" required autoComplete="off" placeholder="name@company.com" className="w-64 max-w-full rounded-xl border border-line px-3 py-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">Can
                <select name="role" defaultValue="editor" className="rounded-xl border border-line px-3 py-2 text-sm font-normal">
                  <option value="editor">Edit and make videos</option>
                  <option value="commenter">Only view</option>
                </select>
              </label>
              <SubmitButton pending={pending} pendingText="Inviting…">Invite</SubmitButton>
            </div>
            <p className="text-xs text-muted">
              Editors change the script and slides, and make videos using <strong>their own</strong> daily video limit. Only you approve a video as final, delete the lesson or invite people.
              The more editors you add, the more videos can be made in a day.
            </p>
            {state?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{state.error}</p>}
            {state?.ok && <p role="status" className="rounded-2xl bg-[#e3f5ec] px-4 py-3 text-sm text-[#187348]">{state.ok}</p>}
          </form>
        )}
      </div>
    </details>
  );
}
