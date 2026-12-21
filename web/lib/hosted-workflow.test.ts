import { afterEach, describe, expect, it, vi } from "vitest";
import { changedScript, saveRevision } from "./lesson-guard";
import type { LessonRow } from "./lesson-view";
import { createClient } from "@/lib/supabase/server";
import { makeVideo } from "@/app/(app)/lessons/video-actions";
import { startVideoJob } from "./cloud-job";
import { draftReviews } from "./draft-reviews";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./events", () => ({ logDone: vi.fn() }));
vi.mock("./cloud-job", () => ({ isCloudWorkerConfigured: () => true, startVideoJob: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  getSession: async () => ({ profile: { id: "author", approved: true, suspended: false } }),
}));

// The lesson lookup (who may open it) has its own tests; here it hands back the lesson the test set up.
const access = vi.hoisted(() => ({ value: null as unknown, need: "" }));
vi.mock("@/lib/lesson-access", () => ({
  failed: (r: { error?: string }) => "error" in r,
  loadLesson: async (_id: string, need: string) => { access.need = need; return access.value; },
}));

afterEach(() => vi.clearAllMocks());

function setup(revision: number | null) {
  const query = {
    update: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: revision === null ? null : { plan_rev: revision } }),
    rpc: vi.fn().mockResolvedValue({ error: null }), from: vi.fn().mockReturnThis(),
  };
  const db = query as unknown as Awaited<ReturnType<typeof createClient>>;
  vi.mocked(createClient).mockResolvedValue(db);
  access.value = revision === null ? { error: "That lesson wasn't found." } : { row: { id: "lesson", plan_rev: revision }, role: "editor", supabase: db, userId: "author" };
  return { db, query };
}

describe("hosted authoring", () => {
  const row = { id: "lesson", plan_rev: 3, updated_at: "original" } as LessonRow;
  it("filters the write by both revision and timestamp and returns the database revision", async () => {
    const { db, query } = setup(4);
    expect(await saveRevision(db, row, 3, { title: "New" })).toEqual({ revision: 4 });
    expect(query.eq.mock.calls).toEqual([["id", "lesson"], ["plan_rev", 3], ["updated_at", "original"]]);
  });
  it("refuses stale writes and treats a lost race or denied update as unsaved", async () => {
    const { db, query } = setup(null);
    expect(await saveRevision(db, row, 2, {})).toEqual({ error: changedScript });
    expect(query.update).not.toHaveBeenCalled();
    expect(await saveRevision(db, row, 3, {})).toEqual({ error: changedScript });
  });
  it("works without optional review tables", async () => {
    const { query } = setup(3);
    query.eq.mockResolvedValue({ error: { code: "PGRST205" } });
    expect(await draftReviews(true)).toBeNull();
  });
  it("dispatches Cloud Run only after Supabase accepts the current revision's job", async () => {
    const { query } = setup(3);
    const form = new FormData();
    form.set("lessonId", row.id);
    form.set("revision", "2");
    expect(await makeVideo(null, form)).toHaveProperty("error");
    expect(query.rpc).not.toHaveBeenCalled();
    form.set("revision", "3");
    query.rpc.mockResolvedValueOnce({ error: { message: "already_running" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await makeVideo(null, form)).toHaveProperty("error");
    log.mockRestore();
    expect(startVideoJob).not.toHaveBeenCalled();
    vi.mocked(startVideoJob).mockResolvedValueOnce({ started: true });
    expect(await makeVideo(null, form)).toBeNull();
    expect(query.rpc).toHaveBeenCalledWith("request_video", { p_lesson: "lesson" });
    expect(access.need).toBe("edit"); // an editor may make a video; the database applies THEIR daily limit
    expect(startVideoJob).toHaveBeenCalledOnce();
  });
});
