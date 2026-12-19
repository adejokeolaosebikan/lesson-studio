import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { apiStore } from "@/lib/sqlite/server";
import { validScene, voiceKey } from "@/lib/cut";
import { SPEEDS } from "@/lib/timing";
import { VOICES } from "@/lib/voices";

// Bound concurrent model loads in the local Next server. A preview never claims a render job.
let active = false;
export async function POST(request: Request) {
  const store = await apiStore();
  if (store instanceof Response) return store;
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 150000) return fail("Invalid preview request.");
  const { lesson, video, scene, speaker, speed } = await request.json().catch(() => null) ?? {};
  if (typeof lesson !== "string" || typeof video !== "string" || !store.entry("video", lesson, video))
    return fail("Video unavailable.", 404);
  if (active) return fail("Another preview is running. Try again shortly.", 429);
  let clip: string | undefined;
  if (!VOICES.some(v => v.id === speaker) || !SPEEDS.some(s => s.id === speed) ||
    !validScene(scene, r => {
      const bytes = store.recording(lesson, voiceKey(r));
      if (bytes) clip = Buffer.from(bytes).toString("base64");
      return !!bytes;
    })) return fail("Check the text and recording first.");
  active = true;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), "studio-voice-"));
    const python = process.env.STUDIO_PYTHON || join(homedir(), ".lesson-studio/venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    const env: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV, HF_HUB_OFFLINE: "1" };
    for (const name of ["HOME", "PATH", "TMPDIR", "USERPROFILE", "SYSTEMROOT", "TEMP", "KOKORO_MODEL_DIR", "STUDIO_MODELS", "QWEN_ALIGN_PYTHON"])
      if (process.env[name]) env[name] = process.env[name];
    const child = spawn(/* turbopackIgnore: true */ python, ["-m", "render.audition", dir], {
      cwd: resolve(process.cwd(), "../worker"), stdio: ["pipe", "ignore", "ignore"], timeout: 180000, env,
    });
    const abort = () => child.kill();
    request.signal.addEventListener("abort", abort, { once: true });
    try {
      await new Promise<void>((done, reject) => {
        child.on("error", reject);
        child.on("close", code => code === 0 ? done() : reject(new Error("Preview failed")));
        child.stdin.on("error", abort);
        child.stdin.end(JSON.stringify({ scene, speaker, speed, clip }));
      });
    } finally {
      request.signal.removeEventListener("abort", abort);
    }
    return new Response(await readFile(join(dir, "preview.wav")), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store" },
    });
  } catch {
    return fail("Preview failed. Check the local speech model and recording, then try again.", 503);
  } finally {
    active = false;
    if (dir) await rm(dir, { force: true, recursive: true });
  }
}
