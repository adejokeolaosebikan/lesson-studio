import { Clapperboard, Lightbulb, PencilLine } from "lucide-react";
import SampleVideo from "@/components/SampleVideo";
import StartCard from "@/components/StartCard";
import { STAGES } from "@/lib/onboarding";

const ICONS = { idea: Lightbulb, edit: PencilLine, video: Clapperboard } as const;

/** What someone with no lessons sees: the start card, how it goes in three small cards, and a real example to watch. */
export default function FirstVisit({ videosPerDay }: { videosPerDay: number }) {
  return (
    <div className="grid gap-7">
      <StartCard videosPerDay={videosPerDay} />

      <section aria-label="How it goes" className="grid gap-3">
        <h2 className="text-lg font-extrabold">How it goes</h2>
        <ol className="grid grid-cols-3 gap-3">
          {STAGES.map((s) => {
            const Icon = ICONS[s.icon];
            return (
              <li key={s.title} className="grid content-start gap-1 rounded-2xl border border-line p-3 sm:p-4">
                <span className="text-blue" aria-hidden><Icon size={22} /></span>
                <p className="mt-1 text-sm font-bold leading-snug">{s.title}</p>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-label="An example" className="grid gap-3">
        <h2 className="text-lg font-extrabold">An example</h2>
        <SampleVideo />
      </section>
    </div>
  );
}
