import Link from "next/link";
import { StudioMark } from "@/components/StudioMark";

// Google sign-in and signed-out visitors link to these public pages.
export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="account-public !content-start">
      <div className="account-legal">
        <Link href="/" className="account-public-brand">
          <StudioMark /> Lesson Studio
        </Link>
        <article className="account-panel account-document">
          {children}
        </article>
        <nav aria-label="Legal" className="account-legal-links">
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms of service</Link>
        </nav>
      </div>
    </main>
  );
}
