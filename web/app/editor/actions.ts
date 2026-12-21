"use server";

import { revalidatePath } from "next/cache";
import { allowedReferences, signedRequest, workspace } from "@/lib/video-edit";
import { isCloudWorkerConfigured, startVideoJob } from "@/lib/cloud-job";
import { videoRequestMessage } from "@/lib/video-errors";
import type { Cut } from "@/lib/cut";

const stale = "Another tab changed this draft. Copy your edits and refresh.";

export async function saveCut(lesson: string, video: string, revision: number, draft: Cut) {
  const edit = await workspace(lesson,video);
  if (!edit) return { error: "This video or its original script is no longer available." };
  const cut = edit.validate(draft);
  if (!cut || !await allowedReferences(edit,cut.sections))
    return { error: "Check the narration, voice settings and your uploaded media for each scene." };
  const { data, error } = await edit.db.rpc("save_video_edit", { p_video: video, p_revision: revision, p_body: cut });
  if (error) return { error: "Couldn't save the draft. Check your connection and editing access." };
  return data ? { revision: Number(data) } : { error: stale };
}

export async function exportCut(lesson: string, video: string, revision: number) {
  const edit = await workspace(lesson,video);
  if (!edit?.saved || edit.revision !== revision) return stale;
  if (!await allowedReferences(edit,edit.saved.sections)) return "Use only your own voice uploads as references.";
  const request = signedRequest("video-edit",{ lesson, video, author: edit.userId, revision, cut: edit.saved });
  if (!request) return "The video maker needs a render token.";
  const { error } = await edit.db.rpc("request_video_edit", { p_video: video, p_revision: revision, p_request: request });
  if (error) return error.message.includes("changed_edit") ? stale : videoRequestMessage(error);
  if (isCloudWorkerConfigured()) await startVideoJob();
  revalidatePath(`/lessons/${lesson}`);
  return null;
}

export async function suggestLine(lesson: string, video: string, text: string, instruction: string) {
  if (!await workspace(lesson,video) || !text?.trim() || text.length > 5000 || !instruction?.trim() || instruction.length > 1000)
    return { error: "Choose a passage and describe your change." };
  try {
    const { writingProvider } = await import("@/lib/ai/writing-choice");
    const { reviseSlide } = await import("@/lib/ai/provider");
    const writer = await writingProvider(lesson);
    const revised = await reviseSlide(writer.ai, {
      section: { design: "bullets", heading: "Voiceover", points: [], narration: text },
      instruction: "Revise only the spoken passage. Return only the replacement in narration. " + instruction,
      lessonTitle: "Narration", narrationWords: text.split(/\s+/).length,
    });
    if (revised?.narration) return { text: revised.narration, label: writer.label };
  } catch { /* Keep the editable text intact on provider failure. */ }
  return { error: "No suggestion returned. Edit the passage directly or check your writing provider." };
}
