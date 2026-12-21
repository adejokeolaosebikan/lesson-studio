/**
 * Turns what the database says when "Make the video" is refused into a sentence the user can act on.
 * The rules live in the database function request_video (0004_video_jobs.sql), which raises short codes.
 */
export function videoRequestMessage(error: { code?: string; message?: string }): string {
  const text = error.message ?? "";
  // PGRST202: the function doesn't exist, i.e. 0004_video_jobs.sql hasn't been run.
  if (error.code === "PGRST202" || /could not find the function/i.test(text)) {
    return "The video queue isn't set up yet. Run supabase/migrations/0004_video_jobs.sql in the Supabase SQL Editor, then try again.";
  }
  const daily = text.match(/daily_limit:(\d+)/);
  if (daily) {
    const n = Number(daily[1]);
    return `You've reached today's limit of ${n} video${n === 1 ? "" : "s"}. It resets at midnight UTC.`;
  }
  if (text.includes("already_running")) return "A video is already being made for this lesson.";
  if (text.includes("not_ready")) return "This lesson isn't on the Video step.";
  if (text.includes("not_allowed")) return "You can look at this lesson but not make videos for it.";
  if (text.includes("not_found")) return "That lesson wasn't found.";
  if (text.includes("suspended")) return "This account is paused, so it can't make videos. Contact the owner.";
  if (text.includes("not_signed_in")) return "Your session has ended. Sign in again.";
  return "Couldn't queue the video. Try again in a moment.";
}
