import { afterEach, describe, expect, it, vi } from "vitest";
import { postImage } from "./post-image";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("postImage", () => {
  it("tries once more after a sign-in hiccup, then succeeds", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(reply(401, { error: "Sign in again to add pictures." })).mockResolvedValueOnce(reply(200, { src: "/api/slide-image/a/b/c.webp" }));
    vi.stubGlobal("fetch", fetchMock);
    const p = postImage(new FormData());
    await vi.advanceTimersByTimeAsync(2000);
    expect(await p).toEqual({ ok: true, out: { src: "/api/slide-image/a/b/c.webp" } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("says the sign-in ended, and that nothing is lost, when it is still signed out", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => reply(401, { error: "x" })));
    const p = postImage(new FormData());
    await vi.advanceTimersByTimeAsync(2000);
    const r = await p;
    expect(r.ok).toBe(false);
    expect(r.out?.error).toContain("sign-in ended");
    expect(r.out?.error).toContain("Nothing on this page is lost");
  });
  it("does not retry an ordinary failure", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(415, { error: "Use a PNG, JPG or WebP picture." }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await postImage(new FormData());
    expect(r).toEqual({ ok: false, out: { error: "Use a PNG, JPG or WebP picture." } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
