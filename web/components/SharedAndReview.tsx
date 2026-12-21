import Link from "next/link";
import { LessonRow } from "@/components/ui";
import { roleLabel } from "@/lib/lesson-roles";
import type { ReviewItem } from "@/lib/sharing-data";
import { loadSharedLessons } from "@/lib/sharing-data";
import type { Role } from "@/lib/lesson-roles";
import type { Lesson } from "@/lib/data";

/** Home: videos an editor asked the owner to approve, waiting for this person's answer. */
export function NeedsReview({ items }: { items: ReviewItem[] }) {
  if (!items.length) return null;
  return (
    <section className="grid gap-2" aria-label="Needs your review">
      <h2 className="text-lg font-bold">Needs your review</h2>
      {items.map(({ request: r, lessonTitle, by, when }) => (
        <Link key={r.id} href={`/lessons/${r.lesson_id}?step=review`} className="rounded-xl border border-[#f3d28a] bg-[#fff8e6] p-4 hover:bg-[#fff2d6]">
          <span className="font-semibold">{by} asks you to approve a video for “{lessonTitle}”</span>
          <span className="block text-xs text-muted">{when}{r.message ? ` · ${r.message}` : ""}</span>
        </Link>
      ))}
    </section>
  );
}

/** Home: lessons other people invited this person to. */
export async function SharedWithMe({ userId }: { userId: string }) {
  const shared: { lesson: Lesson; role: Role }[] = await loadSharedLessons(userId);
  if (!shared.length) return null;
  return (
    <section aria-label="Shared with me">
      <h2 className="mb-4 text-2xl font-extrabold">Shared with me</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {shared.map(({ lesson, role }) => (
          <div key={lesson.id} className="grid gap-1">
            <LessonRow lesson={lesson} />
            <p className="px-2 text-xs font-semibold text-muted">You are: {roleLabel(role)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
