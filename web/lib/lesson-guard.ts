import type { createClient } from "@/lib/supabase/server";
import type { LessonRow } from "@/lib/lesson-view";
import { canEditStep, hasReached } from "@/lib/lesson-steps";
import type { StepKey } from "@/lib/data";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Is a video being made (queued or in progress) for this lesson right now? */
export async function videoBeingMade(supabase: Db, lessonId: string): Promise<boolean> {
  if (process.env.VIDEO_JOB) {
    const { data, error } = await supabase.rpc("video_in_progress", { p_lesson: lessonId });
    return Boolean(error || data);
  }
  const { data } = await supabase.from("jobs").select("id").eq("lesson_id", lessonId).eq("kind", "video").in("state", ["queued", "working"]).limit(1);
  return Boolean(data?.length);
}

/**
 * Null when the person may change this step of the lesson now, otherwise the plain-words reason. The rules are in
 * `canEditStep` (lib/lesson-steps.ts). Jobs can only exist once a lesson has reached the Video step, so earlier steps skip
 * the extra lookup (these checks run on every autosave).
 */
export async function whyNotEditable(supabase: Db, row: Pick<LessonRow, "id" | "stage">, step: StepKey): Promise<string | null> {
  const busy = hasReached(row.stage, "video") ? await videoBeingMade(supabase, row.id) : false;
  const result = canEditStep(row.stage, step, busy);
  return result.ok ? null : result.reason;
}
