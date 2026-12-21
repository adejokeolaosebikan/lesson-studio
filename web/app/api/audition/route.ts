import { validScene, voiceKey } from "@/lib/cut";
import { allowedReferences, signedRequest, workspace } from "@/lib/video-edit";
import { SPEEDS } from "@/lib/timing";
import { isKnownVoice } from "@/lib/voices";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const url = process.env.AUDITION_URL;
  if (!url) return fail("Scene preview is unavailable. Export a copy to hear your changes.",503);
  if (request.headers.get("content-type") !== "application/json") return fail("Choose a scene.");
  const { lesson, video, scene, speaker, speed } = await request.json().catch(() => null) ?? {};
  const edit = await workspace(lesson,video);
  if (!edit || !isKnownVoice(speaker) || !SPEEDS.some(s => s.id === speed) ||
      !validScene(scene,r => voiceKey(r).startsWith(edit.folder)) ||
      !await allowedReferences(edit,[scene])) return fail("Check your voice settings and recording.",403);
  const body = signedRequest("audition", { scene, speaker, speed, folder: edit.folder, issued: Math.floor(Date.now()/1000) });
  if (!body) return fail("The video maker needs a render token.",503);
  try {
    const audio = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(90000) });
    if (audio.ok && audio.headers.get("content-type") === "audio/wav")
      return new Response(audio.body,{ headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store" } });
  } catch { /* Surface the same safe error for timeouts and a stopped worker. */ }
  return fail("Couldn't record this preview. Check the video maker and try again.",502);
}
