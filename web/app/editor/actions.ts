"use server";

import { revalidatePath } from "next/cache";
import { authorStore } from "@/lib/sqlite/server";
import { editSource } from "@/lib/sqlite/cuts";
import { buildCut, voiceKey, type Cut } from "@/lib/cut";
import { utcDayStart } from "@/lib/usage";

export async function saveCut(lesson: string, video: string, revision: number, draft: Cut) {
  const store = await authorStore();
  const source = editSource(store, lesson, video);
  if (!source) return { error: "This video or its original script is no longer available." };
  const cut = buildCut(source, draft, r => !!store.recording(lesson, voiceKey(r)), src => {
    const key = src.slice("/api/slide-image/".length);
    return key.startsWith(`${store.owner}/${lesson}/`) && !!store.image(key);
  });
  if (!cut) return { error: "Check the narration, voice settings and media for each scene." };
  const next = store.saveDraft(lesson, video, revision, cut);
  return next ? { revision: next } : { error: "Another tab changed this draft. Copy your edits and refresh." };
}

export async function exportCut(lesson: string, video: string, revision: number) {
  const store = await authorStore();
  const error = store.queue(lesson, utcDayStart(Date.now()), undefined, { video, revision });
  if (!error) revalidatePath(`/lessons/${lesson}`);
  return error;
}

export async function suggestLine(lesson: string, video: string, text: string, instruction: string) {
  const store = await authorStore();
  if (!store.entry("video", lesson, video) || !text?.trim() || text.length > 5000 || !instruction?.trim() || instruction.length > 1000)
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
