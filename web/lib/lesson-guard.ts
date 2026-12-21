import type { createClient } from "@/lib/supabase/server";
import type { LessonRow } from "@/lib/lesson-view";
import { canEditStep, hasReached } from "@/lib/lesson-steps";
import type { StepKey } from "@/lib/data";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Is a video being made (queued or in progress) for this lesson right now? */
export async function videoBeingMade(supabase: Db, lessonId: string): Promise<boolean> {
  const { data, error } = await supabase.from("jobs").select("id").eq("lesson_id", lessonId).eq("kind", "video").in("state", ["queued", "working"]).limit(1);
  return Boolean(error || data?.length);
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

export const changedScript = "The script changed or could not be saved. Copy your edits and refresh.";

/** A missing form field must never authorize a write to revision zero. */
export function submittedRevision(fd: FormData) {
  const raw = fd.get("revision");
  return typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : -1;
}

/** Migration 0007 advances plan_rev in the same statement as the plan write. */
export async function saveRevision(db: Db, row: LessonRow, revision: number, patch: Partial<LessonRow>) {
  if (!Number.isSafeInteger(revision) || revision < 0 || revision !== row.plan_rev) return { error: changedScript };
  const { data, error } = await db.from("lessons").update(patch)
    .eq("id", row.id).eq("plan_rev", revision).eq("updated_at", row.updated_at)
    .select("plan_rev").maybeSingle();
  if (error || !Number.isSafeInteger(data?.plan_rev)) return { error: changedScript };
  return { revision: data!.plan_rev as number };
}
