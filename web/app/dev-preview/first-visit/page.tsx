import { notFound } from "next/navigation";
import FirstVisit from "@/components/FirstVisit";

// Development only: what a brand-new person sees on the home page, without needing an account with no lessons.
export default function FirstVisitPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto my-6 max-w-5xl rounded-xl bg-[var(--surface)] p-6 sm:p-10">
      <h1 className="sr-only">First lesson</h1>
      <FirstVisit videosPerDay={3} />
    </main>
  );
}
