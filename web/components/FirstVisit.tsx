import SampleVideo from "@/components/SampleVideo";
import StartCard from "@/components/StartCard";
import TryIt from "@/components/TryIt";

/** What someone with no lessons sees: the start card, a small working editor to play with, and a real example to watch. */
export default function FirstVisit({ videosPerDay }: { videosPerDay: number }) {
  return (
    <div className="grid gap-7">
      <StartCard videosPerDay={videosPerDay} />

      <TryIt />

      <section aria-label="An example" className="grid gap-3">
        <h2 className="text-lg font-extrabold">An example</h2>
        <SampleVideo />
      </section>
    </div>
  );
}
