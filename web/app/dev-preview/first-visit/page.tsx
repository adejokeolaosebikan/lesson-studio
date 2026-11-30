import { notFound } from "next/navigation";
import FirstVisit from "@/components/FirstVisit";

// Development only: what a brand-new person sees on the home page, without needing an account with no lessons.
export default function FirstVisitPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="mx-auto my-6 max-w-5xl rounded-[36px] bg-white/95 p-6 card-shadow sm:p-10">
      <FirstVisit videosPerDay={3} />
    </div>
  );
}
