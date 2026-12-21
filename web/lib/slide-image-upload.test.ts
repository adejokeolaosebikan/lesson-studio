import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/slide-image/route";
import { createClient } from "@/lib/supabase/server";
import { loadLesson } from "@/lib/lesson-access";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/lesson-access", () => ({ failed: (r: { error?: string }) => "error" in r, loadLesson: vi.fn() }));

const LESSON = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OWNER = "11111111-1111-1111-1111-111111111111";
const EDITOR = "22222222-2222-2222-2222-222222222222";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function request() {
  const form = new FormData();
  form.set("file", new File([PNG], "a.png", { type: "image/png" }));
  form.set("lessonId", LESSON);
  return new NextRequest("http://localhost/api/slide-image", { method: "POST", body: form });
}

function signedIn() {
  const upload = vi.fn().mockResolvedValue({ error: null });
  vi.mocked(createClient).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: EDITOR } } }) }, storage: { from: () => ({ upload }) } } as never);
  return upload;
}

afterEach(() => vi.clearAllMocks());

describe("POST /api/slide-image", () => {
  it("lets an editor upload, and stores the picture in the lesson OWNER's folder", async () => {
    const upload = signedIn();
    vi.mocked(loadLesson).mockResolvedValue({ row: { id: LESSON, owner_id: OWNER }, role: "editor", supabase: {}, userId: EDITOR } as never);
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(vi.mocked(loadLesson)).toHaveBeenCalledWith(LESSON, "edit");
    expect(upload.mock.calls[0][0]).toMatch(new RegExp(`^${OWNER}/${LESSON}/`));
    expect((await res.json()).src).toMatch(new RegExp(`^/api/slide-image/${OWNER}/${LESSON}/`));
  });
  it("refuses someone who may only view (403), and uploads nothing", async () => {
    const upload = signedIn();
    vi.mocked(loadLesson).mockResolvedValue({ error: "You can look at this lesson but not change it." });
    expect((await POST(request())).status).toBe(403);
    expect(upload).not.toHaveBeenCalled();
  });
  it("says 404 for a lesson the person cannot see", async () => {
    signedIn();
    vi.mocked(loadLesson).mockResolvedValue({ error: "That lesson wasn't found." });
    expect((await POST(request())).status).toBe(404);
  });
});
