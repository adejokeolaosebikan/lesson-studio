import type { Section } from "./ai/prompts";
import { normalizeRecording, type Recording } from "./slide-voice";
import { DEFAULTS, SPEEDS, type LessonSettings } from "./timing";
import { DEFAULT_THEME, type Theme } from "./theme";
import { storedVoice } from "./stored-voice";
import { isKnownVoice as known } from "./voices";
import { musicSettings } from "./music";
import { normalizeExtras, type Extra } from "./extras";

import { readTour } from "./walkthrough";
import { treatments } from "./motion";

export type Chapter = {
  animation?: { kind: string; reason?: string; starts: number[]; durations: number[] };
  start: number; voice: string; end?: number; speech?: number; stop?: number;
  peaks?: number[]; estimated?: boolean;
  words?: { start: number; end: number; text: string }[];
};

export type Tone = { first: number; end: number; pitch: number; gain: number };
export type Scene = Section & import("./motion").Motion & { targetLabel?: string;
  tones?: Tone[];
  reference?: Recording; pace?: number; pitch?: number; gain?: number; denoise?: boolean;
  push?: number; shake?: number; ease?: "smooth" | "linear"; cue?: "click" | "chime" | "none";
};

export type Cut = {
  title: string; objective: string; revision: number; sections: Scene[]; theme?: Theme;
  settings: LessonSettings & { musicTrack?: "studio"; musicLevel?: number };
};

/** Normalize saved edits at read time, leaving the source video and recordings untouched. */
export function storedCut(cut: Cut): Cut {
  return { ...cut, settings: { ...cut.settings, voice: storedVoice(cut.settings.voice) },
    sections: cut.sections.map(s => ({ ...s, speaker: s.speaker ? storedVoice(s.speaker) : undefined, reference: undefined })) };
}

export function passage(text: string, chapter: Chapter, from: number, to: number) {
  const words = Array.from(text.matchAll(/\S+/g));
  const timed = chapter.words;
  if (!timed?.length || !words.length) return null;
  let cursor = 0;
  const normalized = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  let start = -1, end = -1;
  for (const word of timed) {
    while (cursor < words.length && !normalized(words[cursor][0])) cursor++;
    if (!normalized(word.text)) continue;
    const match = words[cursor++];
    if (!match || normalized(match[0]) !== normalized(word.text)) return null;
    if (word.end <= from || word.start >= to) continue;
    if (start === -1) start = match.index;
    end = match.index + match[0].length;
  }
  return start < 0 ? null : { start, end };
}

const count = (s: string) => s.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;

// Word offsets survive retiming and UTF-16 differences between the browser and worker.
export function editPassage(scene: Scene, selection: { start: number; end: number }, line: string, pitch: number, gain: number) {
  const before = scene.narration.slice(0, selection.start);
  const after = scene.narration.slice(selection.end);
  const first = count(before);
  const oldEnd = first + count(scene.narration.slice(selection.start, selection.end));
  const end = first + count(line);
  const delta = end - oldEnd;
  const tones = (scene.tones ?? []).filter(t => t.end <= first || t.first >= oldEnd)
    .map(t => t.first >= oldEnd ? { ...t, first: t.first + delta, end: t.end + delta } : t);
  if (end > first && (pitch || gain)) tones.push({ first, end, pitch, gain });
  return { narration: before + line + after, tones: tones.sort((a,b) => a.first - b.first) };
}

const between = (n: unknown, low: number, high: number) =>
  typeof n === "number" && Number.isFinite(n) && n >= low && n <= high;
export const voiceKey = (r: Recording) => r.src.slice("/api/slide-voice/".length);

export function validScene(scene: Scene, owns: (recording: Recording) => boolean) {
  if (!scene || typeof scene.narration !== "string" || !/[\p{L}\p{N}]/u.test(scene.narration) ||
    scene.narration.length > 5000 || (scene.speaker !== undefined && !known(scene.speaker))) return false;
  if ([scene.pitch, scene.gain, scene.pace, scene.push, scene.shake, scene.denoise, scene.ease, scene.cue].some(value => value === null)) return false;
  if ((scene.treatment !== undefined && (typeof scene.treatment !== "string" || !Object.hasOwn(treatments, scene.treatment))) ||
      (scene.beatSound !== undefined && !["none", "click", "chime"].includes(scene.beatSound)) ||
      (scene.travel !== undefined && !between(scene.travel, .3, 1.2)) ||
      (scene.offset !== undefined && !between(scene.offset, -.6, .6)) ||
      [scene.focusX, scene.focusY].some(v => v !== undefined && !between(v, 0, 100)) ||
      (scene.placement !== undefined && !between(scene.placement, -30, 30))) return false;
  if (scene.tones !== undefined) {
    if (!Array.isArray(scene.tones) || scene.tones.length > 100) return false;
    const words = count(scene.narration);
    let previous = 0;
    for (const t of scene.tones) {
      if (!t || !Number.isInteger(t.first) || !Number.isInteger(t.end) || t.first < previous || t.end <= t.first ||
          t.end > words || !between(t.pitch, -4, 4) || !between(t.gain, -24, 6)) return false;
      previous = t.end;
    }
  }
  if (scene.reference !== undefined) return false;
  const take = scene.recording;
  if (take !== undefined && (!normalizeRecording(take) || !owns(take))) return false;
  return between(scene.pace ?? 1, .75, 1.25) && between(scene.pitch ?? 0, -4, 4) &&
    between(scene.gain ?? 0, -24, 6) && typeof (scene.denoise ?? false) === "boolean" &&
    between(scene.push ?? 0, 0, 8) && between(scene.shake ?? 0, 0, 2) &&
    ["smooth", "linear"].includes(scene.ease ?? "smooth") && ["none", "click", "chime"].includes(scene.cue ?? "none");
}

// A client may edit sound, headings and picture placement, never inject a new template or source.
export function buildCut(source: Cut, input: Cut, owns: (r: Recording) => boolean, ownsImage: (src: string) => boolean): Cut | null {
  const s = input?.settings;
  if (!s || !known(s.voice) || !SPEEDS.some(p => p.id === s.speed) ||
    typeof s.music !== "boolean" || typeof s.captions !== "boolean" || s.musicLevel === null || !between(s.musicLevel ?? 2, 1, 20) ||
    (s.musicTrack !== undefined && s.musicTrack !== "studio") ||
    !Array.isArray(input.sections) || input.sections.length !== source.sections.length) return null;
  const sections: Scene[] = [];
  for (const [i, scene] of input.sections.entries()) {
    if (!validScene(scene, owns) || typeof scene.heading !== "string" || scene.heading.length > 500) return null;
    const { narration, speaker, heading, pace, gain, pitch, denoise, push, shake, ease, cue } = scene;
    const { treatment, travel, offset, focusX, focusY, placement, beatSound } = scene;
    const extras = normalizeExtras(scene.extras);
    if (extras?.some((e: Extra) => e.type === "image" && (!e.src || (!source.sections[i].extras?.some(x => x.src === e.src) && !ownsImage(e.src))))) return null;
    const tour = readTour(scene.tour, {...source.sections[i], extras});
    if (scene.tour !== undefined && !tour || treatment === "walkthrough" && !tour) return null;
    sections.push({ ...source.sections[i], heading, extras, tour, narration: narration.trim(), speaker, pace, gain, pitch, denoise,
      treatment, travel, offset, focusX, focusY, placement, beatSound,
      push, shake, ease, cue, tones: scene.tones?.map(({ first, end, pitch, gain }) => ({ first, end, pitch, gain })),
      recording: normalizeRecording(scene.recording), reference: undefined });
  }
  const { voice, speed, captions } = s;
  const theme = source.theme ?? DEFAULT_THEME;
  const colors = { ...theme.colors };
  for (const key of ["primary", "dark", "panel", "text"] as const) {
    const color = input.theme?.colors?.[key] ?? colors[key];
    if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return null;
    colors[key] = color;
  }
  return { ...source, sections, theme: { ...theme, colors }, settings: { ...DEFAULTS, ...source.settings, voice, speed, captions, ...musicSettings(s) } };
}
