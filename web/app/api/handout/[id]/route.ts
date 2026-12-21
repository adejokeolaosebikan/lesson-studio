import { activeProfile } from "@/lib/config";
import { guide } from "@/lib/guide";
import { isUuid } from "@/lib/ids";
import { failed, loadLesson } from "@/lib/lesson-access";
import { getSession } from "@/lib/supabase/server";
import { videoFileName } from "@/lib/video-data";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { profile } = await getSession();
  if (!activeProfile(profile)) return new Response(null, { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response(null, { status: 404 });
  const access = await loadLesson(id, "view"); // anyone on the lesson may download its guide
  if (failed(access)) return new Response(null, { status: 404 });
  const { row, supabase: db } = access;
  if (!row.plan) return new Response(null, { status: 404 });

  const name = videoFileName(row.title).slice(0, -4);
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const videoId = new URL(request.url).searchParams.get("video");
  if (!videoId) {
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Content-Disposition", `attachment; filename="${name}-guide.txt"`);
    return new Response(guide(row.plan), { headers });
  }

  const { data: video } = await db.from("videos").select("storage_path,plan_rev,captions")
    .eq("id", videoId).eq("lesson_id", id).maybeSingle();
  if (!video || row.final_video_id !== videoId || !row.plan_rev || video.plan_rev !== row.plan_rev) {
    return new Response("Approve a render of the current script first.", { status: 409 });
  }
  const job = await db.from("jobs").select("result").eq("lesson_id",id).eq("kind","video")
    .eq("state","done").eq("result->>video_id",videoId).maybeSingle();
  if (job.error) return new Response("Could not load the approved script.", { status: 503 });
  const text = guide(job.data?.result?.source ?? row.plan);
  const media = await db.storage.from("videos").createSignedUrl(video.storage_path, 300);
  if (!media.data) return new Response(null, { status: 404 });
  return Response.json({
    name, text, url: media.data.signedUrl,
    manifest: { status: "local-export", source: row.idea?.release ?? null, lessonId: id,
      revision: row.plan_rev, videoId, captions: video.captions },
  }, { headers });
}
