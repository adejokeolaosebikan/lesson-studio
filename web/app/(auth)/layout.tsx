import Link from "next/link";
import { StudioMark } from "@/components/StudioMark";

export default function AuthLayout({ children }: Pick<LayoutProps<"/">, "children">) {
  return (
    <main className="account-public">
      <div className="account-auth">
        <Link href="/" className="account-public-brand">
          <StudioMark /> Lesson Studio
        </Link>
        <div className="account-panel account-auth-panel">{children}</div>
        <p className="text-center text-xs leading-relaxed text-muted">
          By continuing you agree to the <Link href="/terms" className="text-blue underline underline-offset-2">terms of service</Link> and{" "}
          <Link href="/privacy" className="text-blue underline underline-offset-2">privacy policy</Link>.
        </p>
      </div>
    </main>
  );
}
