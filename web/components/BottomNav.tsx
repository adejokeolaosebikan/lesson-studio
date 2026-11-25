"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Film, Home, Plus, User } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/lessons", label: "Lessons", Icon: Film },
  { href: "/new", label: "New", Icon: Plus, accent: true },
  { href: "/usage", label: "Usage", Icon: BarChart3 },
  { href: "/profile", label: "Profile", Icon: User },
];

export default function BottomNav() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-6"
    >
      <ul className="card-shadow flex w-full max-w-md items-center justify-between rounded-[28px] bg-blue px-4 py-3 text-white shadow-[0_18px_40px_-12px_rgba(20,50,150,0.6)]">
        {ITEMS.map(({ href, label, Icon, accent }) => {
          const on = active(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-label={label}
                aria-current={on ? "page" : undefined}
                className={
                  accent
                    ? "grid h-12 w-12 place-items-center rounded-full bg-white text-blue transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    : "relative grid h-12 w-12 place-items-center rounded-2xl transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                }
              >
                <Icon size={accent ? 24 : 22} strokeWidth={on ? 2.4 : 1.6} className={on || accent ? "" : "opacity-80"} />
                {on && !accent && <span className="absolute -top-1 h-1.5 w-1.5 rounded-full bg-white" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
