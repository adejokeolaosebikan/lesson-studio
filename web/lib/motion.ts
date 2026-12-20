import { tourFor, type Tour } from "./walkthrough";
import type { Chapter, Scene } from "./cut";
import type { SlideContent } from "./designs";
import { stories, type Story, inferStory, isStory, supportsStory } from "./story";

const names = Object.fromEntries(Object.entries(stories).map(([id, [name]]) => [id, name])) as Record<Story, string>;

export const treatments = {
  auto: "Automatic", map: "Branch diagram", rewrite: "Before and after",
  walkthrough: "Animated walkthrough", guide: "Guided pointer", ...names, classic: "Original slide",
};
export type Treatment = keyof typeof treatments;
export type Motion = {
  tour?: Tour;
  treatment?: Treatment;
  travel?: number;
  offset?: number;
  focusX?: number;
  focusY?: number;
  placement?: number;
  beatSound?: "click" | "chime" | "none";
};

export function motionFor(s: SlideContent & Motion): Treatment {
  const mode = s.treatment ?? "auto";
  if ((mode === "auto" || mode === "walkthrough") && tourFor(s)) return "walkthrough";
  if (mode === "classic" || s.design === "cover" || Object.keys(s.overrides ?? {}).length) return "classic";
  const extras = s.extras ?? [];
  if (extras.length) {
    const images = extras.filter(e => e.type === "image");
    const marks = extras.filter(e => e.mark === "arrow" || e.mark === "ring");
    if (s.design !== "bullets" || s.points?.length || images.length !== 1 || !images[0].src ||
        marks.length !== 1 || (mode !== "guide" && mode !== "auto")) return "classic";
    const [m] = marks, [pic] = images;
    // The SVG arrow's tip is at (8, 8) in its 100-unit square before rotation.
    const r = (m.turn ?? 0) * Math.PI / 180;
    const d = m.mark === "ring" ? 0 : -.42 * Math.min(m.w, m.h);
    const x = m.x + m.w / 2 + d * (Math.cos(r) - Math.sin(r));
    const y = m.y + m.h / 2 + d * (Math.cos(r) + Math.sin(r));
    const inside = (e: typeof pic) => x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h;
    return inside(pic) && !extras.some(e => e.mark === "blur" && inside(e)) ? "guide" : "classic";
  }
  const cards = s.cards ?? [];
  if (!["cards", "numbered-list", "steps"].includes(s.design) || s.shot && !s.shot.skipped ||
      !s.heading?.trim() || cards.length < 2 || cards.length > 5 ||
      cards.some(c => c.items?.length || c.tag || !c.body?.trim())) return "classic";
  if (isStory(mode)) return supportsStory(mode, cards) ? mode : "classic";
  const pair = cards.length === 2 && cards[0].body!.trim() !== cards[1].body!.trim();
  if (mode === "rewrite") return pair ? "rewrite" : "classic";
  if (mode === "auto" && pair && /^(before|original|draft)$/i.test(cards[0].title?.trim() ?? "") &&
      /^(after|revised|revision)$/i.test(cards[1].title?.trim() ?? "")) return "rewrite";
  if (mode === "map") return "map";
  if (mode === "auto") {
    if (s.design === "steps") return "process";
    const inferred = inferStory(cards);
    if (inferred) return inferred;
    if (s.design === "cards") return "map";
  }
  return "classic";
}

// Preserve order and repeated words, including punctuation and case changes.
export function changedWords(a: string, b: string) {
  const words = (s: string) => s.trim().split(/\s+/);
  const x = words(a), y = words(b);
  const kept = [new Set<number>(), new Set<number>()];
  if (x.length * y.length > 4096) return kept;
  const n = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  x.forEach((v, i) => y.forEach((w, j) => {
    n[i+1][j+1] = v === w ? 1 + n[i][j] : Math.max(n[i][j+1], n[i+1][j]);
  }));
  let i = x.length, j = y.length;
  while (i && j) {
    if (x[i-1] === y[j-1]) { kept[0].add(--i); kept[1].add(--j); }
    else if (n[i-1][j] >= n[i][j-1]) i--;
    else j--;
  }
  return kept;
}

// The last export only establishes a fallback for the layout and speech it measured.
function fallbackInputs(s: Scene) {
  return JSON.stringify([s.treatment, s.design, s.heading, s.subtitle, s.cards, s.extras, s.placement,
    s.tour, s.targetLabel, s.narration, s.pace, s.speaker, s.recording, s.reference]);
}

// Use the last export's voice anchors for scrubbing. Before the first animated
// export the draft distributes entrances over the available speech interval.
export function draftBeat(scene: Scene, chapter: Chapter, time: number, source: Scene, speechChanged = false) {
  const kind = motionFor(scene);
  const a = chapter.animation;
  if (kind === "classic") return undefined;
  if (a?.kind === "classic" && a.reason && !speechChanged && fallbackInputs(source) === fallbackInputs(scene)) return undefined;
  const tour = kind === "walkthrough" ? tourFor(scene) : undefined;
  const n = tour?.steps.length ?? (kind === "guide" ? 1 : scene.cards!.length);
  const speech = chapter.speech ?? chapter.start;
  const span = Math.max(.01, (chapter.stop ?? chapter.end ?? speech + 1) - speech);
  let duration = Math.min(scene.travel ?? (tour ? 1 : .6), span / n * .85);
  const useAnchors = a?.kind === kind && a.starts.length === n &&
    (!tour || (!speechChanged && scene.narration === source.narration &&
      JSON.stringify(tour) === JSON.stringify(tourFor(source))));
  if (tour && useAnchors && scene.travel===source.travel && scene.offset===source.offset) {
    return a.starts.reduce((sum, start, i) => {
      const p = Math.min(1,Math.max(0,(time-start)/a.durations[i]));
      return sum + (scene.ease==="linear" ? p : p*p*(3-2*p));
    },0);
  }
  // The worker shortens both entrances to fit a brief answer. Reuse its
  // measured duration and apply no anticipation to the spoken response.
  let answer: number | undefined;
  if (useAnchors && kind === "recall" && n === 2) {
    const words = chapter.words ?? [];
    const questions = words.flatMap((w, i) => w.text.includes("?") ? [i] : []);
    const onset = questions.length === 1 ? words[questions[0] + 1]?.start : undefined;
    if ((scene.travel !== source.travel || scene.offset !== source.offset) &&
        !chapter.estimated && !a.reason && onset !== undefined && onset > speech && onset < speech + span) {
      answer = onset;
      duration = Math.min(duration, onset - speech, speech + span - onset);
    }
    if (scene.travel === source.travel && a.durations[1] > 0) duration = a.durations[1];
  }
  let beat = 0, previous = chapter.start - duration;
  for (let i = 0; i < n; i++) {
    const lead = i === 1 && answer !== undefined ? 0 : .42;
    const cue = answer !== undefined ? (i === 1 ? answer : speech)
      : useAnchors ? a.starts[i] - (source.offset ?? 0) + a.durations[i] * lead : speech + span * i / n;
    const start = Math.max(previous + duration, Math.min(speech + span - (n-i)*duration, cue + (scene.offset ?? 0) - duration * lead));
    const p = Math.min(1, Math.max(0, (time - start) / duration));
    beat += scene.ease === "linear" ? p : p*p*(3-2*p);
    previous = start;
  }
  return beat;
}

// Screens-first slides have a single screenshot. Keep its marker and blur masks
// registered to the same pixels when the editor moves or scales the picture.
export function movePicture(extras: import("./extras").Extra[], id: string, patch: Partial<import("./extras").Extra>) {
  const images = extras.filter(e => e.type === "image");
  const image = images.find(e => e.id === id);
  if (!image) return extras;
  const next = { ...image, ...patch };
  const scaleX = next.w / image.w, scaleY = next.h / image.h;
  return extras.map(e => {
    if (e === image) return next;
    if (images.length !== 1 || e.type !== "mark") return e;
    return { ...e, x: next.x + (e.x - image.x) * scaleX, y: next.y + (e.y - image.y) * scaleY,
      w: e.w * scaleX, h: e.h * scaleY };
  });
}
