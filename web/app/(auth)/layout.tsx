import Link from "next/link";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="relative z-10 mx-auto grid min-h-screen w-full max-w-md place-items-center px-4 py-10">
      <div className="card-shadow w-full rounded-[32px] bg-white/95 p-7 sm:p-9">
        <div className="mb-7 flex items-center gap-2 text-lg font-extrabold">
          <span className="h-3 w-3 rounded-full bg-blue" aria-hidden /> Lesson Studio
        </div>
        {children}
        <p className="mt-6 text-center text-xs text-muted">
          By continuing you agree to the <Link href="/terms" className="underline">terms of service</Link> and{" "}
          <Link href="/privacy" className="underline">privacy policy</Link>.
        </p>
      </div>
    </main>
  );
}
