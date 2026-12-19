import Link from "next/link";
import { TopBar } from "@/components/ui";
import LessonStatus from "@/components/LessonStatus";
import { LessonWorkProvider } from "@/components/LessonWork";
import { describeLesson } from "@/lib/lesson-steps";
import NewLessonForm from "@/components/NewLessonForm";

export default function NewLesson() {
  const status = describeLesson({ stage: "idea", hasProposals: false, hasPlan: false, activities: [], nowMs: 0 });
  return (
    <div className="grid max-w-2xl gap-6">
      <TopBar back="/" />
      <div>
        <h1 className="text-3xl font-extrabold">What should this lesson teach?</h1>
        <p className="mt-2 text-muted">Describe the topic in a sentence or two.</p>
      </div>

      <LessonWorkProvider>
        <LessonStatus {...status} activities={[]} logAvailable nowMs={0} current="idea" />
        <Link className="w-fit text-sm font-semibold text-blue underline" href="/profile/writing-model">Choose writing model</Link>
        <NewLessonForm />
      </LessonWorkProvider>
    </div>
  );
}
