import Link from "next/link";

// Public pages (no sign-in needed) so Google's sign-in screen and anyone else can read the privacy policy and terms.
export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="relative z-10 mx-auto min-h-screen w-full max-w-2xl px-4 py-10">
      <div className="card-shadow rounded-[32px] bg-white/95 p-7 sm:p-10">
        <Link href="/" className="mb-7 flex items-center gap-2 text-lg font-extrabold">
          <span className="h-3 w-3 rounded-full bg-blue" aria-hidden /> Lesson Studio
        </Link>
        <article className="space-y-4 leading-relaxed text-ink [&_h1]:text-3xl [&_h1]:font-extrabold [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_a]:text-blue [&_a]:underline">
          {children}
        </article>
        <nav className="mt-10 flex gap-4 border-t border-line pt-5 text-sm text-muted">
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms of service</Link>
        </nav>
      </div>
    </main>
  );
}
