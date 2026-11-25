import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchLatestVideo, fetchVideoJob, videoFileName } from "@/lib/video-data";

type R = { data?: unknown; error?: { code: string; message: string } | null };

/** A stand-in for the Supabase query builder: every chained call returns itself, and awaiting it returns the next queued result. */
function db(results: R[], signed: { watch?: R; save?: R } = {}) {
  const queue = [...results];
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order"]) chain[m] = () => chain;
  chain.limit = async () => queue.shift() ?? { data: [], error: null };
  const createSignedUrl = vi.fn(async (_p: string, _s: number, opts?: { download: string }) => (opts ? signed.save : signed.watch) ?? { data: { signedUrl: opts ? "https://save" : "https://watch" }, error: null });
  const client = { from: () => chain, storage: { from: () => ({ createSignedUrl }) } };
  return { client: client as unknown as SupabaseClient, createSignedUrl };
}

describe("fetchVideoJob", () => {
  it("returns the newest job", async () => {
    const row = { state: "working", message: "Drawing", progress: 0.4, created_at: "t0", updated_at: "t1" };
    expect(await fetchVideoJob(db([{ data: [row], error: null }]).client, "L1")).toEqual(row);
  });

  it("returns null when there is none", async () => {
    expect(await fetchVideoJob(db([{ data: [], error: null }]).client, "L1")).toBeNull();
  });

  it("still works before the progress column exists (0004 not run yet): retries without it", async () => {
    const row = { state: "queued", message: "Waiting", created_at: "t0", updated_at: null };
    const got = await fetchVideoJob(db([{ data: null, error: { code: "42703", message: "no column" } }, { data: [row], error: null }]).client, "L1");
    expect(got).toEqual({ ...row, progress: null });
  });

  it("returns null, without throwing, on any other error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fetchVideoJob(db([{ data: null, error: { code: "XX000", message: "boom" } }]).client, "L1")).toBeNull();
    spy.mockRestore();
  });
});

describe("fetchLatestVideo", () => {
  const row = { id: "V1", storage_path: "U1/L1/J1.mp4", seconds: 95.6, voice: "en-US-JennyNeural", captions: true, created_at: "t" };

  it("signs a watch link and a download link, for an hour, for the video's own path", async () => {
    const { client, createSignedUrl } = db([{ data: [row], error: null }]);
    const v = await fetchLatestVideo(client, "L1", "Feedback that lands");
    expect(v).toMatchObject({ id: "V1", url: "https://watch", downloadUrl: "https://save", seconds: 95.6 });
    expect(createSignedUrl).toHaveBeenCalledWith("U1/L1/J1.mp4", 3600);
    expect(createSignedUrl).toHaveBeenCalledWith("U1/L1/J1.mp4", 3600, { download: "feedback-that-lands.mp4" });
  });

  it("is null when there is no video yet", async () => {
    expect(await fetchLatestVideo(db([{ data: [], error: null }]).client, "L1", "T")).toBeNull();
  });

  it("is null, not a broken page, if the links can't be signed", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = db([{ data: [row], error: null }], { watch: { data: null, error: { code: "x", message: "denied" } } });
    expect(await fetchLatestVideo(client, "L1", "T")).toBeNull();
    spy.mockRestore();
  });
});

describe("videoFileName", () => {
  it("keeps only safe characters so a title can never break the download", () => {
    expect(videoFileName("Feedback that lands!")).toBe("feedback-that-lands.mp4");
    expect(videoFileName("../../etc/passwd")).toBe("etc-passwd.mp4");
    expect(videoFileName("   ")).toBe("lesson.mp4");
    expect(videoFileName("a".repeat(200)).length).toBeLessThanOrEqual(64);
  });
});
