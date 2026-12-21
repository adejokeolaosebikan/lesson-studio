import { connection } from "next/server";
import { createClient, getSession } from "@/lib/supabase/server";

// How many videos a person has made today and this month, from the real records (the job queue and the videos table).
// A video counts the moment it is queued, working or done, and failed ones don't: the same rule the database uses to
// enforce the daily limit (request_video in migration 0004), so what you see here is what the limit checks.

/** Midnight UTC at the start of the day containing `ms`. The daily limit resets then. */
export const utcDayStart = (ms: number) => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

/** Midnight UTC at the start of the month containing `ms`. */
export const utcMonthStart = (ms: number) => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};

export type UsageSummary = {
  today: number;
  limit: number;
  left: number;
  /** 0..100, for a progress bar. */
  pct: number;
  /** "1 of 3 videos used today". */
  label: string;
  thisMonth: number;
};

/** The numbers and wording for the usage displays. Pure, so the arithmetic and the plurals are tested. */
export function summarizeUsage(today: number, limit: number, thisMonth: number): UsageSummary {
  const safeLimit = Math.max(1, Math.round(limit));
  const used = Math.max(0, Math.round(today));
  return {
    today: used,
    limit: safeLimit,
    left: Math.max(0, safeLimit - used),
    pct: Math.min(100, Math.round((used / safeLimit) * 100)),
    label: `${used} of ${safeLimit} video${safeLimit === 1 ? "" : "s"} used today`,
    thisMonth: Math.max(0, Math.round(thisMonth)),
  };
}

/** The signed-in person's usage, or null when signed out. Never throws: a failed read counts as zero. */
export async function loadUsage(): Promise<UsageSummary | null> {
  await connection();
  const { user, profile } = await getSession();
  if (!user) return null;
  const supabase = await createClient();
  const now = Date.now();
  const [today, month] = await Promise.all([
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("kind", "video").in("state", ["queued", "working", "done"]).gte("created_at", new Date(utcDayStart(now)).toISOString()),
    supabase.from("videos").select("id", { count: "exact", head: true }).gte("created_at", new Date(utcMonthStart(now)).toISOString()),
  ]);
  if (today.error) console.error(`[loadUsage] ${today.error.code} ${today.error.message}`);
  return summarizeUsage(today.count ?? 0, profile?.daily_render_limit ?? 3, month.count ?? 0);
}
