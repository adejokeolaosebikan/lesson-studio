import Link from "next/link";
import { Suspense } from "react";
import { CircleHelp, LayoutTemplate } from "lucide-react";
import StudioNav, { ToolLink } from "@/components/StudioNav";
import { StudioMark } from "@/components/StudioMark";
import Gate from "@/components/Gate";
import Tour from "@/components/Tour";
import NotificationBell from "@/components/NotificationBell";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="studio">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <header className="studio-nav">
        <Link href="/" className="studio-brand"><StudioMark />Lesson Studio</Link>
        <Suspense fallback={null}><StudioNav /></Suspense>
        <div className="studio-tools">
          <Suspense fallback={null}>
            <ToolLink href="/templates" label="Templates" className="mobile-templates"><LayoutTemplate size={19} aria-hidden /></ToolLink>
          </Suspense>
          <Link href="/?tour=1" aria-label="Quick tour" title="Quick tour">
            <CircleHelp size={19} aria-hidden /><span>Quick tour</span>
          </Link>
          <Suspense fallback={<span className="size-11" />}><NotificationBell /></Suspense>
        </div>
      </header>
      <div className="studio-page">
        <main id="main-content" tabIndex={-1}>
          <Suspense fallback={<div role="status" className="studio-loading">Opening workspace…</div>}>
            <Gate>{children}</Gate>
          </Suspense>
        </main>
        <footer>
          <Link href="/terms">Terms of service</Link>
          <Link href="/privacy">Privacy policy</Link>
        </footer>
      </div>
      <Suspense fallback={null}><Tour /></Suspense>
    </div>
  );
}
