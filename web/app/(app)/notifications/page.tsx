import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, Bell } from "lucide-react";
import MarkReadButton from "@/components/MarkReadButton";
import { loadNotifications } from "@/lib/sharing-data";

async function List() {
  const { items, unread } = await loadNotifications(50);

  return (
    <>
      {unread > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{unread} unread</p>
          <MarkReadButton />
        </div>
      )}
      {items.length === 0 ? (
        <div className="account-panel grid justify-items-start gap-2">
          <Bell size={20} aria-hidden className="mb-1 text-muted" />
          <p className="font-bold">You’re all caught up</p>
          <p className="text-sm text-muted">Invitations and approval requests will appear here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {items.map((item) => {
            const content = (
              <>
                <span className="grid min-w-0 gap-1">
                  <span className="text-sm font-semibold [overflow-wrap:anywhere]">{item.message}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    {item.when}
                    {!item.read_at && <span className="rounded-sm border border-blue/40 bg-blue-soft px-1.5 py-0.5 font-semibold text-blue">Unread</span>}
                  </span>
                </span>
                {item.lesson_id && <ArrowUpRight size={16} aria-hidden className="shrink-0 text-muted" />}
              </>
            );
            const row = "flex min-h-16 items-center justify-between gap-3 p-4";
            return (
              <li key={item.id}>
                {item.lesson_id
                  ? <Link href={`/lessons/${item.lesson_id}?step=review`} className={row + " hover:bg-blue-soft"}>{content}</Link>
                  : <div className={row}>{content}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function NotificationsPage() {
  return (
    <div className="account-page max-w-3xl">
      <header className="account-heading"><h1>Notifications</h1></header>
      <Suspense fallback={<p role="status" className="text-muted">Loading notifications…</p>}><List /></Suspense>
    </div>
  );
}
