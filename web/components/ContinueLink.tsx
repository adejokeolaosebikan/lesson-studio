import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { STEPS, type StepKey } from "@/lib/data";

/** The one clear way forward when someone is looking at a step they have already passed: "Continue to Slides". */
export default function ContinueLink({ to, href }: { to: StepKey; href: string }) {
  const label = STEPS.find((s) => s.key === to)?.label ?? to;
  return (
    <div className="flex justify-end">
      <Link href={href} className="inline-flex items-center gap-2 rounded-lg bg-blue px-6 py-3 text-sm font-bold text-[var(--on-blue)] transition hover:bg-blue-deep">
        Continue to {label} <ArrowRight size={18} aria-hidden />
      </Link>
    </div>
  );
}
