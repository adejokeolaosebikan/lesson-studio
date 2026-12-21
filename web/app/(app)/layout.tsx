import Link from "next/link";
import { Suspense } from "react";
import BottomNav from "@/components/BottomNav";
import Gate from "@/components/Gate";
import Tour from "@/components/Tour";
import NotificationBell from "@/components/NotificationBell";

// The signed-in app: the white card on the gradient, the floating nav, and a gate that checks login and approval.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-5xl flex-col px-3 pt-3 sm:px-6 sm:pt-8">
        <div className="card-shadow relative flex-1 overflow-hidden rounded-t-[32px] bg-white/95 sm:mb-28 sm:rounded-[36px]">
          <a href="#main-content" className="skip-link">Skip to content</a>
          <div className="flex justify-end px-4 pt-3 sm:px-10 sm:pt-5">
            <Suspense fallback={<span className="h-10 w-10" />}><NotificationBell /></Suspense>
          </div>
          <main id="main-content" tabIndex={-1} className="min-w-0 px-4 pb-36 pt-2 sm:px-10 sm:pb-12 sm:pt-3">
            <Suspense fallback={<div className="h-64 animate-pulse rounded-[28px] bg-blue-soft" />}>
              <Gate>{children}</Gate>
            </Suspense>
            <p className="mt-10 flex justify-center gap-4 text-xs text-muted">
              <Link href="/terms" className="underline">Terms of service</Link>
              <Link href="/privacy" className="underline">Privacy policy</Link>
            </p>
          </main>
        </div>
      </div>
      <Suspense fallback={null}>
        <BottomNav />
        <Tour />
      </Suspense>
    </>
  );
}
