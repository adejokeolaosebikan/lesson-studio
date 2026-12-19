import type { Studio } from "./database";
import { DEFAULTS } from "../timing";
import { renderVoice } from "../voices";
import type { Cut } from "../cut";

export function editSource(store: Studio, lesson: string, video: string) {
  const row = store.lesson(lesson);
  const item = store.entry("video", lesson, video);
  if (!row?.plan || !item) return null;
  // Old videos had no snapshot. Never pair one with a later script.
  if (!item.source && (item.plan_rev == null || item.plan_rev !== row.plan_rev)) return null;
  const settings = { ...DEFAULTS, ...row.settings };
  const source: Cut = item.source ?? {
    title: row.plan.title, objective: row.plan.objective, sections: row.plan.sections.map((section, i) => ({
      ...section, speaker: section.speaker ?? renderVoice(item.chapters?.[i]?.voice ?? item.voice ?? settings.voice).id,
    })), revision: item.plan_rev!,
    settings: { ...settings, captions: item.captions ?? settings.captions, music: item.music ?? true,
      speed: item.speed === "faster" || item.speed === "slower" ? item.speed : "normal" },
    theme: settings.templateId ? store.templates().find(t => t.id === settings.templateId)?.theme : undefined,
  };
  return { ...source, settings: { ...DEFAULTS, music: true, ...source.settings, voice: renderVoice(source.settings.voice).id } };
}
