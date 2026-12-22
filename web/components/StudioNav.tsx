"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, Clapperboard, House, LayoutTemplate, Plus, UserRound } from "lucide-react";

const destinations = [
  { href: "/", label: "Home", Icon: House },
  { href: "/lessons", label: "Lessons", Icon: Clapperboard },
  { href: "/new", label: "New", Icon: Plus },
  { href: "/templates", label: "Templates", Icon: LayoutTemplate },
  { href: "/usage", label: "Usage", Icon: ChartNoAxesColumn },
  { href: "/profile", label: "Profile", Icon: UserRound },
];

export function ToolLink({ href, label, className, children }: {
  href: string; label: string; className?: string; children: React.ReactNode;
}) {
  const path = usePathname();
  return (
    <Link href={href} aria-label={label} title={label} className={className}
      aria-current={path === href ? "page" : path.startsWith(href + "/") ? "location" : undefined}>
      {children}
    </Link>
  );
}

export default function StudioNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main">
      {destinations.map(({ href, label, Icon }) => (
        <Link key={href} href={href} data-tour={`nav-${label.toLowerCase()}`}
          aria-current={path === href ? "page" : path.startsWith(href + "/") ? "location" : undefined}>
          <Icon size={19} strokeWidth={1.8} aria-hidden />
          <span>{label}{href === "/new" && <span className="new-suffix"> lesson</span>}</span>
        </Link>
      ))}
    </nav>
  );
}
