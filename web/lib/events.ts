// The activity log: a row when something starts, updated when it finishes. The log is a convenience for the user,
// so nothing in here may ever break the action it records: every failure is caught and only written to the server log.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StepKey } from "@/lib/data";
import { ACTIVITY_PAGE_SIZE, type Activity } from "@/lib/lesson-steps";

export type Tracker = {
  /** Mark it finished. The message is shown in the log, e.g. "5 slides in 8 seconds". */
  done(message?: string): Promise<void>;
  /** Mark it failed. The message is shown to the user, so it must be one they can read. */
  fail(message: string): Promise<void>;
};

const NOOP: Tracker = { async done() {}, async fail() {} };

/** Which AI is configured, for the log: "gemini · gemini-3.5-flash-lite". Never includes a key. */
export function aiLabel(env: Record<string, string | undefined> = process.env): string {
  const provider = env.AI_PROVIDER?.trim() || "mock";
  if (provider === "mock") return "demo AI";
  const model = provider === "anthropic" ? env.ANTHROPIC_MODEL?.trim() || "claude-haiku-5-5" : env.AI_MODEL?.trim();
  return model ? `${provider} · ${model}` : provider;
}

export const seconds = (startMs: number) => Math.max(1, Math.round((Date.now() - startMs) / 1000));

/** Record that something has started. Returns a tracker to finish it with. */
export async function startActivity(supabase: SupabaseClient, lessonId: string, step: StepKey, label: string): Promise<Tracker> {
  try {
    const { data, error } = await supabase.from("lesson_events").insert({ lesson_id: lessonId, step, label, state: "working" }).select("id").single();
    if (error || !data) {
      console.error(`[events] start failed: ${error?.code} ${error?.message}`);
      return NOOP;
    }
    const finish = async (state: "done" | "error", message?: string) => {
      const { error: e } = await supabase.from("lesson_events").update({ state, message: message ?? null, finished_at: new Date().toISOString() }).eq("id", data.id);
      if (e) console.error(`[events] finish failed: ${e.code} ${e.message}`);
    };
    return {
      done: (m) => finish("done", m).catch(() => {}),
      fail: (m) => finish("error", m).catch(() => {}),
    };
  } catch (e) {
    console.error(`[events] ${(e as Error).message}`);
    return NOOP;
  }
}

/** Record something that happened instantly, such as an approval. */
export async function logDone(supabase: SupabaseClient, lessonId: string, step: StepKey, label: string, message?: string): Promise<void> {
  try {
    const now = new Date().toISOString();
    const { error } = await supabase.from("lesson_events").insert({ lesson_id: lessonId, step, label, state: "done", message: message ?? null, finished_at: now });
    if (error) console.error(`[events] log failed: ${error.code} ${error.message}`);
  } catch (e) {
    console.error(`[events] ${(e as Error).message}`);
  }
}

/** A page of activity, ordered by start time and a unique tie-breaker. An unreadable history is distinct from an empty one. */
export async function fetchActivity(supabase: SupabaseClient, lessonId: string, limit = ACTIVITY_PAGE_SIZE, before?: Pick<Activity, "created_at" | "id">): Promise<{ rows: Activity[]; available: boolean; more?: boolean }> {
  let query = supabase
    .from("lesson_events").select("id, step, label, state, message, created_at, finished_at").eq("lesson_id", lessonId);
  if (before) query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01";
    if (!missing) console.error(`[events] read failed: ${error.code} ${error.message}`);
    return { rows: [], available: false };
  }
  const rows = (data as Activity[] | null) ?? [];
  return { rows: rows.slice(0, limit), available: true, more: rows.length > limit };
}
