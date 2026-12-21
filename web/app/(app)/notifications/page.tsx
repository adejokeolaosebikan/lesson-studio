import { Suspense } from "react";
import Link from "next/link";
import { TopBar } from "@/components/ui";
import MarkReadButton from "@/components/MarkReadButton";
import { loadNotifications } from "@/lib/sharing-data";

async function List() {
  const { items, unread } = await loadNotifications(50);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Notifications</h1>
        {unread > 0 && <MarkReadButton />}
      </div>
      {items.length === 0 ? (
        <p className="rounded-2xl bg-blue-soft p-5 text-sm text-muted">Nothing yet. You will see invitations and approval requests here.</p>
      ) : (
        <ul className="grid gap-2">
          {items.map((n) => {
            const body = (
              <>
                <span className="font-semibold [overflow-wrap:anywhere]">{n.message}</span>
                <span className="block text-xs text-muted">{n.when}</span>
              </>
            );
            const cls = `block rounded-2xl border p-4 ${n.read_at ? "border-line" : "border-blue bg-blue-soft/50"}`;
            return <li key={n.id}>{n.lesson_id ? <Link href={`/lessons/${n.lesson_id}?step=review`} className={cls}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
          })}
        </ul>
      )}
    </>
  );
}

export default function NotificationsPage() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <TopBar back="/" />
      <Suspense fallback={<div className="h-40 animate-pulse rounded-[28px] bg-blue-soft" />}><List /></Suspense>
    </div>
  );
}
