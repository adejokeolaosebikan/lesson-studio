import Link from "next/link";
import { Plus } from "lucide-react";
import LessonSearch from "@/components/LessonSearch";
import { InProgressCard } from "@/components/ui";
import type { Lesson } from "@/lib/data";
import { loadLessons } from "@/lib/lessons";

function Empty() {
  return (
    <section className="grid gap-3 rounded-3xl bg-blue-soft p-6">
      <h2 className="text-xl font-extrabold">No lessons yet</h2>
      <p className="text-muted">Describe a topic and we will suggest three micro-lesson ideas.</p>
      <Link href="/new" className="inline-flex w-fit items-center gap-2 rounded-2xl bg-blue px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-deep">
        <Plus size={18} /> Make your first lesson
      </Link>
    </section>
  );
}

/** The signed-in user's lessons from the database: the "In Progress" row and the searchable list. */
export async function HomeLessons({ lessons: given }: { lessons?: Lesson[] } = {}) {
  const lessons = given ?? (await loadLessons());
  if (!lessons.length) return <Empty />;
  const inProgress = lessons.filter((l) => l.stage !== "published");
  return (
    <>
      {inProgress.length > 0 && (
        <section>
          <h2 className="mb-4 text-2xl font-extrabold">In Progress</h2>
          <div className="hide-scrollbar -mx-5 flex snap-x scroll-pl-5 gap-4 overflow-x-auto px-5 pb-2 sm:-mx-10 sm:scroll-pl-10 sm:px-10">
            {inProgress.map((l, i) => (
              <InProgressCard key={l.id} lesson={l} first={i === 0} />
            ))}
          </div>
        </section>
      )}
      <LessonSearch lessons={lessons} heading="Recent lessons" />
    </>
  );
}

export async function AllLessons() {
  const lessons = await loadLessons();
  if (!lessons.length) return <Empty />;
  return <LessonSearch lessons={lessons} heading={`${lessons.length} lesson${lessons.length === 1 ? "" : "s"}`} />;
}
