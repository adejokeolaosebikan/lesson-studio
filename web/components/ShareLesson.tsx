"use client";

import { Users } from "lucide-react";
import { useActionState } from "react";
import { inviteToLesson, removeFromLesson } from "@/app/(app)/lessons/sharing-actions";
import SubmitButton from "@/components/SubmitButton";
import { roleLabel, type Role } from "@/lib/lesson-roles";
import type { Person } from "@/lib/lesson-access";
import type { Invite } from "@/lib/sharing-data";

type FormState = { error?: string; ok?: string } | null;

function RemoveButton({ lessonId, userId, email, label }: { lessonId: string; userId?: string; email?: string; label: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(removeFromLesson, null);
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(`${label}?`)) e.preventDefault(); }} className="member-action grid gap-2">
      <input type="hidden" name="lessonId" value={lessonId} />
      {userId && <input type="hidden" name="userId" value={userId} />}
      {email && <input type="hidden" name="email" value={email} />}
      <button type="submit" disabled={pending} className="media-button">{pending ? "Removing…" : label.split(" ")[0]}</button>
      {state?.error && <span role="alert" className="media-error">{state.error}</span>}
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
    <details className="media-disclosure">
      <summary className="media-summary"><Users size={16} aria-hidden /> {summary}</summary>
      <div className="media-disclosure-body">
        <ul className="divide-y divide-line text-sm" aria-label="People on this lesson">
          {people.map((p) => (
            <li key={p.user_id} className="member-row">
              <div className="member-name">
                <div className="media-toolbar">
                  <span className="font-semibold">{p.name}{p.user_id === userId ? " (you)" : ""}</span>
                  <span className="rounded-md bg-blue-soft px-2 py-1 text-xs font-semibold text-blue">{roleLabel(p.role)}</span>
                </div>
                {p.email && p.role !== "owner" && <p className="text-xs text-muted">{p.email}</p>}
              </div>
              {role === "owner" && p.role !== "owner" && <RemoveButton lessonId={lessonId} userId={p.user_id} label="Remove from this lesson" />}
              {role !== "owner" && p.user_id === userId && <RemoveButton lessonId={lessonId} userId={p.user_id} label="Leave this lesson" />}
            </li>
          ))}
          {invites.map((i) => (
            <li key={i.email} className="member-row">
              <div className="member-name">
                <p className="font-semibold">{i.email}</p>
                <p className="text-xs text-muted">Invitation pending · {roleLabel(i.role)}</p>
              </div>
              <RemoveButton lessonId={lessonId} email={i.email} label="Cancel this invitation" />
            </li>
          ))}
        </ul>

        {role === "owner" && (
          <form action={action} className="grid min-w-0 gap-2 border-t border-line pt-4">
            <input type="hidden" name="lessonId" value={lessonId} />
            <div className="share-form">
              <label className="media-field share-email">Email address
                <input name="email" type="email" required autoComplete="off" placeholder="name@company.com" />
              </label>
              <label className="media-field share-role">Access
                <select name="role" defaultValue="editor">
                  <option value="editor">Edit and make videos</option>
                  <option value="commenter">Only view</option>
                </select>
              </label>
              <SubmitButton pending={pending} pendingText="Inviting…">Invite</SubmitButton>
            </div>
            <p className="text-xs text-muted">
              Editors change the script and slides, and make videos using <strong>their own</strong> daily video limit. You approve final videos, delete the lesson and manage access.
            </p>
            {state?.error && <p role="alert" className="media-error">{state.error}</p>}
            {state?.ok && <p role="status" className="rounded-2xl bg-ok/10 px-4 py-3 text-sm text-ok">{state.ok}</p>}
          </form>
        )}
      </div>
    </details>
  );
}
