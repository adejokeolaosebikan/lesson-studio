import Link from "next/link";
import { Bell } from "lucide-react";
import { loadNotifications } from "@/lib/sharing-data";

/** The bell in the page header: a link to the notifications list, with the number not yet read. */
export default async function NotificationBell() {
  const { unread } = await loadNotifications(1);
  return (
    <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-blue-soft">
      <Bell size={20} aria-hidden />
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-[#b0281f] px-1 text-[11px] font-bold leading-5 text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
