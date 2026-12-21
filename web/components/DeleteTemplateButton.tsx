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
      <button type="submit" disabled={pending} className="account-button" data-variant="danger">
        {pending ? "Deleting…" : "Delete"}
      </button>
      {state?.error && <p role="alert" className="text-xs text-[#ffb7af]">{state.error}</p>}
    </form>
  );
}
