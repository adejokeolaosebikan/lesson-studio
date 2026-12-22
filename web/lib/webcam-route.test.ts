import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/slide-voice/route";
import { GET } from "@/app/api/slide-voice/[user]/[lesson]/[file]/route";
import { normalizeSection, forAi } from "./ai/prompts";

const user = "11111111-1111-1111-1111-111111111111";
const lesson = "22222222-2222-2222-2222-222222222222";
const upload = vi.fn().mockResolvedValue({ error: null });
const download = vi.fn();
const loadLesson = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "editor" } } }) },
    storage: { from: () => ({ upload, download }) },
  }),
}));
vi.mock("@/lib/lesson-access", () => ({
  loadLesson: (...args: unknown[]) => loadLesson(...args),
  failed: (access: object) => "error" in access,
}));

it("saves a webcam take in the owner's lesson folder and plays it back as video", async () => {
  const file = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: "video/webm;codecs=vp8,opus" });
  const body = new FormData();
  body.set("lessonId", lesson);
  body.set("file", file, "voice");
  const submit = () => POST(new NextRequest("http://localhost/api/slide-voice", { method: "POST", body }));
  loadLesson.mockResolvedValueOnce({ error: "Access denied" });
  expect((await submit()).status).toBe(403);
  expect(upload).not.toHaveBeenCalled();
  loadLesson.mockResolvedValueOnce({ row: { owner_id: user } });
  const { src } = await (await submit()).json();
  expect(loadLesson).toHaveBeenCalledWith(lesson, "edit");
  const name = src.split("/").pop();
  expect(name).toMatch(/\.camera\.webm$/);
  const path = user + "/" + lesson + "/" + name;
  expect(upload).toHaveBeenCalledWith(path, expect.any(Uint8Array), { contentType: "video/webm", upsert: false });
  const recording = { src, seconds: 3, denoise: true };
  const slide = normalizeSection({ heading: "Example", narration: "Check.", recording });
  expect(slide.recording).toEqual(recording);
  expect(forAi(slide)).not.toHaveProperty("recording");
  download.mockResolvedValueOnce({ data: file });
  const result = await GET(new NextRequest("http://localhost" + src), { params: Promise.resolve({ user, lesson, file: name }) });
  expect(download).toHaveBeenCalledWith(path);
  expect(result.headers.get("content-type")).toBe("video/webm");
  expect(result.headers.get("cache-control")).toContain("private");
});
