"use client";

import { useTransition } from "react";
import { markNotificationsRead } from "@/app/(app)/lessons/sharing-actions";

export default function MarkReadButton() {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => markNotificationsRead())}
      className="account-button">
      {pending ? "Marking…" : "Mark all as read"}
    </button>
  );
}
