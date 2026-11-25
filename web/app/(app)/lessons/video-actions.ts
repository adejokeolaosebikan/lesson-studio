"use server";

import { revalidatePath } from "next/cache";
import { logDone } from "@/lib/events";
import { videoRequestMessage } from "@/lib/video-errors";
import { VOICES } from "@/lib/voices";
import type { LessonRow } from "@/lib/lesson-view";
import { createClient } from "@/lib/supabase/server";
import { DEFAULTS } from "@/lib/timing";

/** Saves the voice and captions choice on the Video step. Returns an error message, or null on success. */
export async function saveVideoSettings(lessonId: string, voice: string, captions: boolean): Promise<{ error?: string }> {
  if (!VOICES.some((v) => v.id === voice)) return { error: "Pick one of the listed voices." };

  const supabase = await createClient();
  const { data } = await supabase.from("lessons").select("*").eq("id", String(lessonId)).maybeSingle();
  const row = data as LessonRow | null;
  if (!row) return { error: "That lesson wasn't found." };
  if (row.stage !== "video") return { error: "This lesson isn't on the Video step." };

  const { error } = await supabase
    .from("lessons")
    .update({ settings: { ...DEFAULTS, ...(row.settings ?? {}), voice, captions: !!captions } })
    .eq("id", row.id);
  if (error) {
    console.error(`[saveVideoSettings] ${error.code} ${error.message}`);
    return { error: "Couldn't save that choice. Try again." };
  }
  return {};
}

// ---------- queueing, approving and re-making ----------

type FormState = { error?: string } | null;

/**
 * "Make the video": asks the database to queue a job. The database function (request_video) applies the rules, so they
 * hold no matter how this is called: it's your lesson, it's on the Video step, nothing is already running, you're under
 * today's limit. The video maker, a separate program on this PC, picks the job up from there.
 */
export async function makeVideo(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_video", { p_lesson: lessonId });
  if (error) {
    console.error(`[makeVideo] ${error.code} ${error.message}`);
    return { error: videoRequestMessage(error) };
  }
  await logDone(supabase, lessonId, "video", "Video requested", "Waiting for the video maker to pick it up.");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** Moves a lesson between the Review and Video/Published steps. Only from the stage the user is actually on. */
async function moveStage(fd: FormData, from: "review", to: "video" | "published", label: string): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.from("lessons").update({ stage: to }).eq("id", lessonId).eq("stage", from).select("id");
  if (error) {
    console.error(`[${label}] ${error.code} ${error.message}`);
    return { error: "Couldn't save that. Try again." };
  }
  if (!data?.length) return { error: "This lesson has already moved on." }; // not on Review, or not yours
  await logDone(supabase, lessonId, "review", label);
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** "Approve": the video is final. */
export async function approveVideo(_prev: FormState, fd: FormData): Promise<FormState> {
  return moveStage(fd, "review", "published", "Video approved");
}

/** "Make it again": back to the Video step to pick a different voice or captions. The old video is kept. */
export async function remakeVideo(_prev: FormState, fd: FormData): Promise<FormState> {
  return moveStage(fd, "review", "video", "Chose to make the video again");
}
