"use client";

import { useActionState } from "react";
import { deleteTemplate, type TemplateState } from "@/app/(app)/templates/actions";

/** Delete with a confirmation, because it can't be undone. Lessons that used the template go back to the built-in look. */
export default function DeleteTemplateButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState<TemplateState, FormData>(deleteTemplate, null);
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!window.confirm(`Delete “${name}”? Lessons that use it will go back to the Found42 look. This can't be undone.`)) e.preventDefault(); }}
      className="grid gap-1"
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="rounded-xl border border-line px-3 py-1.5 text-xs font-semibold text-[#b0281f] transition hover:bg-[#fde8e6] disabled:opacity-60">
        {pending ? "Deleting…" : "Delete"}
      </button>
      {state?.error && <p role="alert" className="text-xs text-[#b0281f]">{state.error}</p>}
    </form>
  );
}
