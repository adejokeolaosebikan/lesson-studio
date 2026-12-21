import "server-only";
import { createHmac } from "node:crypto";
import { buildCut, voiceKey, type Cut, type Chapter } from "./cut";
import { isUuid } from "./ids";
import { failed, loadLesson } from "./lesson-access";
import { DEFAULTS } from "./timing";

// Keep signed URLs and private recordings out of saved drafts. Only the original
// job can supply the script revision, source objects and template.
export async function workspace(lesson: string, video: string) {
  if (!isUuid(video)) return null;
  const access = await loadLesson(lesson, "edit");
  if (failed(access)) return null;
  const { supabase: db, userId, row } = access;
  const [item, job, draft] = await Promise.all([
    db.from("videos").select("seconds,storage_path,plan_rev").eq("id",video).eq("lesson_id",lesson).maybeSingle(),
    db.from("jobs").select("result").eq("lesson_id",lesson).eq("kind","video").eq("state","done")
      .eq("result->>video_id",video).maybeSingle(),
    db.from("video_edits").select("revision,body").eq("video_id",video).eq("author_id",userId).maybeSingle(),
  ]);
  if (!item.data || job.error || draft.error || !row.owner_id) return null;
  const meta = job.data?.result;
  let source: Cut | undefined = meta?.source;
  if (!source) {
    if (!row.plan || row.plan_rev == null || item.data.plan_rev !== row.plan_rev) return null;
    const settings = { ...row.settings, speed: meta?.speed ?? row.settings?.speed, music: meta?.music ?? row.settings?.music };
    const template = settings.templateId ? await db.from("templates").select("theme").eq("id",settings.templateId).maybeSingle() : null;
    source = { title: row.plan.title, objective: row.plan.objective, revision: row.plan_rev,
      sections: row.plan.sections, settings: { ...DEFAULTS, ...settings, speed: settings.speed ?? DEFAULTS.speed },
      theme: template?.data?.theme };
  }
  const original: Cut = { ...source, settings: { ...DEFAULTS, ...source.settings, music: source.settings.music ?? true } };
  if (!original.sections?.length) return null;
  const folder = row.owner_id + "/" + row.id + "/";
  const validate = (value: Cut) => buildCut(original,value,
    r => voiceKey(r).startsWith(folder), src => src.startsWith("/api/slide-image/" + folder));
  const saved = draft.data ? validate(draft.data.body) : null;
  if (draft.data && !saved) return null;
  return { db, userId, folder, item: item.data, original, saved, validate,
    revision: draft.data?.revision ?? 0, chapters: (meta?.chapters ?? []) as Chapter[] };
}

type Workspace = NonNullable<Awaited<ReturnType<typeof workspace>>>;

export async function allowedReferences({ db }: Workspace, scenes: Cut["sections"]) {
  const keys = new Set(scenes.flatMap(s => s.reference ? [voiceKey(s.reference)] : []));
  for (const key of keys) {
    if (process.env.NEXT_PUBLIC_QWEN !== "1") return false;
    const { data } = await db.rpc("owns_voice_upload", { p_path: key });
    if (data !== true) return false;
  }
  return true;
}

export function signedRequest(purpose: "video-edit" | "audition", value: object) {
  const token = process.env.RENDER_TOKEN?.trim();
  if (!token || token.length < 16) return null;
  const payload = JSON.stringify(value);
  const signature = createHmac("sha256",token).update(purpose + "-v1:" + payload).digest("hex");
  return { payload, signature };
}
