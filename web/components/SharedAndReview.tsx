import Link from "next/link";
import { ArrowUpRight, MessageSquare } from "lucide-react";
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
    <section className="grid gap-3" aria-label="Needs your review">
      <h2 className="text-lg font-bold">Needs your review</h2>
      {items.map(({ request: r, lessonTitle, by, when }) => (
        <Link key={r.id} href={`/lessons/${r.lesson_id}?step=review`} className="media-panel grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 hover:border-blue">
          <MessageSquare size={17} className="mt-1 text-blue" aria-hidden />
          <span className="[overflow-wrap:anywhere]">
            <span className="block font-semibold">{lessonTitle}</span>
            <span className="block text-sm text-muted">{by} requested approval · {when}</span>
            {r.message && <span className="mt-1 block text-sm text-muted">{r.message}</span>}
          </span>
          <ArrowUpRight size={16} className="mt-1 text-muted" aria-hidden />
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
      <h2 className="mb-3 text-lg font-bold">Shared with me</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {shared.map(({ lesson, role }) => (
          <div key={lesson.id} className="grid gap-1">
            <LessonRow lesson={lesson} />
            <p className="px-2 text-xs font-semibold text-muted">{roleLabel(role)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
