// "Beats": a slide's voiceover split into sentences, each paired with the card it introduces.
//
// Why: guessing from the finished audio when a card should appear is what made cards drift out of sync. When the
// slide is written as beats, the worker voices each beat as its own clip, so a card starts exactly when its sentence
// starts. The narration text stays the single source of truth: beats are only kept while their sentences still add up
// to it, so editing the narration by hand quietly turns beats off and the old word-matching takes over again.

export type Beat = {
  /** One sentence (or a few) of the voiceover, exactly as it is spoken. */
  say: string;
  /** The card that appears when this sentence starts, counted from 1. Leave out when nothing new appears. */
  show?: number;
};

/** Designs where every card must be introduced by exactly one beat (they build up card by card). */
const BUILD_UP = new Set(["flow", "compare", "command", "chat"]);

const squash = (t: string) => t.replace(/\s+/g, " ").trim();

/**
 * The beats if they are usable for this slide, otherwise undefined (the slide then falls back to key-word matching).
 * Usable means: the sentences add up to the narration, `show` points at real cards in ascending order without repeats,
 * and (for build-up designs) every card is shown.
 */
export function validBeats(raw: unknown, narration: string, design: string, cardCount: number, look?: string): Beat[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 24) return undefined;
  const beats: Beat[] = [];
  let last = 0;
  for (const b of raw) {
    if (!b || typeof b !== "object") return undefined;
    const { say, show } = b as Record<string, unknown>;
    if (typeof say !== "string" || !squash(say)) return undefined;
    if (show === undefined || show === null) { beats.push({ say: squash(say) }); continue; }
    if (typeof show !== "number" || !Number.isInteger(show) || show < 1 || show > cardCount || show <= last) return undefined;
    last = show;
    beats.push({ say: squash(say), show });
  }
  if (squash(beats.map((b) => b.say).join(" ")) !== squash(narration)) return undefined;
  const buildsUp = BUILD_UP.has(design) || (design === "steps" && look === "lit");
  if (buildsUp && last !== cardCount) return undefined;
  if (buildsUp && beats.filter((b) => b.show).length !== cardCount) return undefined;
  return beats;
}

/** The narration written out from its beats, for building a slide whose beats are the source. */
export function narrationOf(beats: Beat[]): string {
  return squash(beats.map((b) => b.say).join(" "));
}
