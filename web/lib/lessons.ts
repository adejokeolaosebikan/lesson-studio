import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Lesson } from "@/lib/data";
import { toLesson, type LessonRow } from "@/lib/lesson-view";
import { fetchActivity } from "@/lib/events";
import { isCloudWorkerConfigured } from "@/lib/cloud-job";
import { describeLesson, type Activity, type NowView, type StepView } from "@/lib/lesson-steps";
import { fetchComments, fetchVersions } from "@/lib/slides-data";
import { fetchLatestVideo, fetchVideoJob, fetchVideos, fetchVideoSummaries, type LessonVideo, type VideoSummary } from "@/lib/video-data";

// Reads go through the signed-in user's session, so row-level security returns only their own lessons.

export async function listLessons(): Promise<LessonRow[]> {
  await connection(); // per-user data: never prerender
  const supabase = await createClient();
  // Row-level security also lets an admin read everyone's lessons, so ask for "mine" explicitly.
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const { data, error } = await supabase.from("lessons").select("*").eq("owner_id", auth.user.id).order("updated_at", { ascending: false }).limit(200);
  if (error) console.error(`[listLessons] ${error.code} ${error.message}`);
  return (data as LessonRow[] | null) ?? [];
}

/** The user's lessons, shaped for the cards and lists. The clock is read here, not inside a page component. */
export async function loadLessons(): Promise<Lesson[]> {
  const rows = await listLessons();
  const now = Date.now();
  return rows.map((r) => toLesson(r, now));
}

export async function getLessonRow(id: string): Promise<LessonRow | null> {
  await connection();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null; // not a lesson id: avoids a pointless database error
  const supabase = await createClient();
  const { data, error } = await supabase.from("lessons").select("*").eq("id", id).maybeSingle();
  if (error) console.error(`[getLessonRow] ${error.code} ${error.message}`);
  return (data as LessonRow | null) ?? null;
}

/** Comments and version history for the Slides step. */
export async function loadSlideExtras(lessonId: string) {
  await connection();
  const supabase = await createClient();
  const [comments, versions] = await Promise.all([fetchComments(supabase, lessonId), fetchVersions(supabase, lessonId)]);
  return { comments, versions };
}

/** One lesson: the raw row (for editing steps) and the display shape (for cards and tabs). */
export async function loadLesson(id: string): Promise<{ row: LessonRow; lesson: Lesson } | null> {
  const row = await getLessonRow(id);
  return row ? { row, lesson: toLesson(row, Date.now()) } : null;
}

export type LessonStatusView = {
  steps: StepView[];
  now: NowView;
  running: boolean;
  activities: Activity[];
  logAvailable: boolean;
  moreActivity?: boolean;
  videoRunning?: boolean;
  nowMs: number;
};

/** Everything the status panel shows: the step list, what is happening now, and the activity log. */
export async function loadLessonStatus(row: LessonRow): Promise<LessonStatusView> {
  await connection();
  const supabase = await createClient();
  const [{ rows, available, more }, job] = await Promise.all([fetchActivity(supabase, row.id), fetchVideoJob(supabase, row.id)]);
  const nowMs = Date.now();
  const idea = row.idea ?? {};
  const view = describeLesson({
    stage: row.stage, hasProposals: (idea.proposals?.length ?? 0) > 0, hasPlan: !!row.plan, activities: rows, nowMs, job, cloudWorker: isCloudWorkerConfigured(),
    // Before migration 0007 there is no approved-video column: treat a published lesson as approved, as it always was.
    approved: row.final_video_id === undefined ? undefined : row.final_video_id !== null,
  });
  return { ...view, videoRunning: job?.state === "working" || job?.state === "queued", activities: rows, logAvailable: available, moreActivity: more, nowMs };
}

/** The lesson's newest finished video with private, one-hour watch and download links, or null. */
/** A cheap list of a lesson's videos (for counts and out-of-date notes). */
export async function loadVideoSummaries(lessonId: string): Promise<VideoSummary[]> {
  await connection();
  return fetchVideoSummaries(await createClient(), lessonId);
}

/** Every video made for a lesson, newest first. */
export async function loadVideos(lessonId: string, title: string): Promise<LessonVideo[]> {
  await connection();
  return fetchVideos(await createClient(), lessonId, title);
}

export async function loadLatestVideo(lessonId: string, title: string): Promise<LessonVideo | null> {
  await connection();
  return fetchLatestVideo(await createClient(), lessonId, title);
}
