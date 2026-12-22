// Reads for the video step: the lesson's video job (what the video maker reports) and its finished video.
// They take a Supabase client so they work from pages and server actions; row-level security limits everything to the
// signed-in user's own rows, and the storage policy limits files to the user's own folder.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { VideoJob } from "@/lib/lesson-steps";

/** How long a watch or download link works. It is private and short on purpose: anyone holding the link can open the file. */
export const LINK_SECONDS = 60 * 60;

/** The newest video job for a lesson, or null if there is none (or the job table isn't readable yet). */
export async function fetchVideoJob(supabase: SupabaseClient, lessonId: string): Promise<VideoJob | null> {
  const { data, error } = await supabase
    .from("jobs").select("state, message, progress, created_at, updated_at").eq("lesson_id", lessonId).eq("kind", "video")
    .order("created_at", { ascending: false }).limit(1);
  if (error) {
    // 42703: the `progress` column doesn't exist yet because 0004_video_jobs.sql hasn't been run. Read without it.
    if (error.code === "42703") {
      const retry = await supabase.from("jobs").select("state, message, created_at, updated_at").eq("lesson_id", lessonId).eq("kind", "video")
        .order("created_at", { ascending: false }).limit(1);
      const row = retry.data?.[0] as Omit<VideoJob, "progress"> | undefined;
      return row ? { ...row, progress: null } : null;
    }
    console.error(`[fetchVideoJob] ${error.code} ${error.message}`);
    return null;
  }
  return (data?.[0] as VideoJob | undefined) ?? null;
}

export type LessonVideo = {
  id: string;
  url: string;          // to watch
  downloadUrl: string;  // to save as a file
  seconds: number | null;
  voice: string | null;
  hasSource?: boolean;
  chapters?: { start: number; voice: string }[];
  music?: boolean;
  speed?: string;
  target?: number;
  captions: boolean | null;
  created_at: string;
  /** The version of the script and slides this video was made from (migration 0007); null for older videos. */
  plan_rev: number | null;
  /** Who made it (their daily limit paid for it). Null for older rows that don't say. */
  made_by: string | null;
};

/** A safe file name from a lesson title: letters, numbers and dashes only. */
export const videoFileName = (title: string) =>
  (title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "lesson") + ".mp4";

type VideoRow = { id: string; storage_path: string; seconds: number | null; voice: string | null; captions: boolean | null; created_at: string; plan_rev?: number | null; owner_id?: string | null };

/** Turns one stored video into a watchable one, with private links that expire after an hour. Null when the links can't be made. */
async function signVideo(supabase: SupabaseClient, v: VideoRow, title: string): Promise<LessonVideo | null> {
  const bucket = supabase.storage.from("videos");
  const [watch, save] = await Promise.all([
    bucket.createSignedUrl(v.storage_path, LINK_SECONDS),
    bucket.createSignedUrl(v.storage_path, LINK_SECONDS, { download: videoFileName(title) }),
  ]);
  if (watch.error || !watch.data || save.error || !save.data) {
    console.error(`[signVideo] couldn't sign links: ${watch.error?.message ?? save.error?.message}`);
    return null;
  }
  return { id: v.id, url: watch.data.signedUrl, downloadUrl: save.data.signedUrl, seconds: v.seconds, voice: v.voice, captions: v.captions, created_at: v.created_at, plan_rev: v.plan_rev ?? null, made_by: v.owner_id ?? null };
}

/** Every finished video for a lesson, newest first (up to `limit`). Making a video again keeps the earlier ones. */
export async function fetchVideos(supabase: SupabaseClient, lessonId: string, title: string, limit = 10): Promise<LessonVideo[]> {
  const ask = (columns: string) => supabase.from("videos").select(columns).eq("lesson_id", lessonId).order("created_at", { ascending: false }).limit(limit);
  let { data, error } = await ask("id, storage_path, seconds, voice, captions, created_at, plan_rev, owner_id");
  if (error?.code === "42703") ({ data, error } = await ask("id, storage_path, seconds, voice, captions, created_at, owner_id")); // migration 0007 not run yet
  if (error) {
    console.error(`[fetchVideos] ${error.code} ${error.message}`);
    return [];
  }
  const signed = await Promise.all(((data as unknown as VideoRow[] | null) ?? []).map((v) => signVideo(supabase, v, title)));
  const videos = signed.filter((v): v is LessonVideo => v !== null);
  if (!videos.length) return videos;
  // New workers add chapter times to the existing jobs.result JSON. Older jobs still play.
  const { data: jobs } = await supabase.from("jobs").select("result").eq("lesson_id", lessonId)
    .eq("kind", "video").eq("state", "done").order("created_at", { ascending: false }).limit(VIDEO_SUMMARY_LIMIT);
  return videos.map(video => {
    const meta = jobs?.find(job => job.result?.video_id === video.id)?.result;
    if (!Array.isArray(meta?.chapters)) return video;
    return { ...video, hasSource: !!meta.source, chapters: meta.chapters.map(({ start, voice }: {start: number; voice: string}) => ({start, voice})), music: meta.music, speed: meta.speed, target: meta.target };
  });
}

/** The newest finished video for a lesson, with private links that expire after an hour. */
export async function fetchLatestVideo(supabase: SupabaseClient, lessonId: string, title: string): Promise<LessonVideo | null> {
  return (await fetchVideos(supabase, lessonId, title, 1))[0] ?? null;
}

export const VIDEO_SUMMARY_LIMIT = 50;
export type VideoSummary = Pick<LessonVideo, "id" | "created_at" | "plan_rev" | "seconds" | "voice" | "captions">;

/** A cheap list of a lesson's videos (no links to sign), for counts and "made from earlier slides" notes. Never throws. */
export async function fetchVideoSummaries(supabase: SupabaseClient, lessonId: string): Promise<VideoSummary[]> {
  const ask = (columns: string) => supabase.from("videos").select(columns).eq("lesson_id", lessonId).order("created_at", { ascending: false }).limit(VIDEO_SUMMARY_LIMIT);
  let { data, error } = await ask("id, created_at, seconds, voice, captions, plan_rev");
  if (error?.code === "42703") ({ data, error } = await ask("id, created_at, seconds, voice, captions"));
  if (error) {
    console.error(`[fetchVideoSummaries] ${error.code} ${error.message}`);
    return [];
  }
  return ((data as unknown as VideoSummary[] | null) ?? []).map((v) => ({ ...v, plan_rev: v.plan_rev ?? null }));
}
