import { afterEach, expect, it, vi } from "vitest";
import { dispatchVideo } from "./video-dispatch";
import { describeLesson } from "./lesson-steps";
import { postImage } from "./post-image";

const job = "projects/fixture/locations/us-east4/jobs/video";
const id = "22222222-2222-4222-8222-222222222222";
afterEach(() => vi.unstubAllGlobals());

it("sends only the requested ID to a fixed Cloud Run job using the runtime identity", async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json({ access_token: "fixture" })).mockResolvedValueOnce(Response.json({ name: "test" }));
  vi.stubGlobal("fetch", send);
  await dispatchVideo(job, id);
  expect(send.mock.calls[0][1].headers).toEqual({ "Metadata-Flavor": "Google" });
  const [url, options] = send.mock.calls[1];
  expect(url).toBe(`https://run.googleapis.com/v2/${job}:run`);
  expect(options.headers.Authorization).toBe("Bearer fixture");
  expect(JSON.parse(options.body).overrides.containerOverrides).toEqual([{ env: [{ name: "VIDEO_JOB_ID", value: id }] }]);
});

it("rejects alternate destinations and malformed IDs before requesting an identity", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  await expect(dispatchVideo("https://example.org", id)).rejects.toThrow();
  await expect(dispatchVideo(job, "oops")).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});

it("does not include provider response bodies in dispatch errors", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("sensitive details", { status: 403 })));
  await expect(dispatchVideo(job, id)).rejects.toThrow(/^Worker identity unavailable \(403\)$/);
});

it("keeps polling a hosted cold start, then offers a retry without PC instructions", () => {
  const status = (seconds: number, state: "queued" | "working") => describeLesson({
    hosted: true, stage: "video", hasPlan: true, hasProposals: true, activities: [], nowMs: seconds * 1000,
    job: { state, message: null, progress: null, created_at: new Date(0).toISOString(), updated_at: null },
  });
  expect(status(60, "queued").running).toBe(true);
  expect(status(301, "queued").now.kind).toBe("stalled");
  expect(status(200, "working").running).toBe(true);
  expect(status(1201, "working").now.kind).toBe("stalled");
});

it("returns a retry message if the network drops while uploading", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  const response = await postImage(new FormData());
  expect(response.out?.error).toContain("connection");
});
