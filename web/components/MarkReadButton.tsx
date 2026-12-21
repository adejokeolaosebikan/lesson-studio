"use client";

import { useTransition } from "react";
import { markNotificationsRead } from "@/app/(app)/lessons/sharing-actions";

export default function MarkReadButton() {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => markNotificationsRead())}
      className="rounded-xl border border-line px-3 py-2 text-sm font-semibold hover:bg-blue-soft disabled:opacity-60">
      {pending ? "Marking…" : "Mark all as read"}
    </button>
  );
}
