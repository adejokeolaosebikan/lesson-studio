import { notFound } from "next/navigation";
import { TopBar } from "@/components/ui";
import SlidePreview from "@/components/slide/SlidePreview";

export const metadata = { title: "Slide designs · Lesson Studio" };

export default function SlidesDev() {
  if (process.env.NODE_ENV === "production") notFound(); // a developer preview, not for the live site
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <TopBar back="/" />
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Developer preview</p>
        <h1 className="text-3xl font-extrabold">Slide designs</h1>
        <p className="mt-1 text-muted">The Found42 template redrawn in HTML. The editor and the video worker will both use this component.</p>
      </div>
      <SlidePreview />
    </div>
  );
}
