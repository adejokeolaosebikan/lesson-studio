import { ToolLink } from "./StudioNav";
import { Bell } from "lucide-react";
import { loadNotifications } from "@/lib/sharing-data";

export default async function NotificationBell() {
  const { unread } = await loadNotifications(1);
  return (
    <ToolLink href="/notifications" label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
      <Bell size={19} aria-hidden />
      <span>Notifications</span>
      {unread > 0 && <strong>{unread > 99 ? "99+" : unread}</strong>}
    </ToolLink>
  );
}
