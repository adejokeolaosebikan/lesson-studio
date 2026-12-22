import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import LessonSearch from "./LessonSearch";
import { InProgressCard } from "./ui";
import type { Lesson } from "@/lib/data";
import { loadLessons } from "@/lib/lessons";

export function HomeLessons({ lessons }: { lessons: Lesson[] }) {
  const active = lessons.filter(lesson => lesson.stage !== "published" || lesson.approved === false).slice(0, 3);
  return (
    <>
      {active.length > 0 && (
        <section className="library-section" aria-label="Continue editing">
          <div className="library-heading">
            <h2>Continue editing</h2>
            <Link href="/lessons">All lessons <ArrowRight size={15} aria-hidden /></Link>
          </div>
          <div className="resume-grid">
            {active.map(lesson => <InProgressCard key={lesson.id} lesson={lesson} />)}
          </div>
        </section>
      )}
      {lessons.length > active.length && (
        <LessonSearch lessons={lessons} heading={active.length ? "Other lessons" : "Recent lessons"} resumeIds={active.map(l => l.id)} />
      )}
    </>
  );
}

export async function AllLessons() {
  const lessons = await loadLessons();
  if (!lessons.length) return (
    <section className="library-empty">
      <h2>No lessons yet</h2>
      <p>Start with a topic and choose from three lesson ideas.</p>
      <Link href="/new" className="studio-action"><Plus size={17} /> Make your first lesson</Link>
    </section>
  );
  return <LessonSearch lessons={lessons} heading={`${lessons.length} lesson${lessons.length === 1 ? "" : "s"}`} />;
}
