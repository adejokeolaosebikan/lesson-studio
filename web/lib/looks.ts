// "Looks": other ways of drawing and animating a slide design, so lessons don't all move the same way.
// A slide with no look is drawn the way its design always was, so existing lessons don't change.
// Keep the names in step with worker/render/states.py (is_scene) and layers.py (WIPE_FOR).

import type { Card } from "@/lib/designs";

export type Look = "timeline" | "crossout" | "lit";

type LookSpec = {
  design: "flow" | "compare" | "steps";
  /** When the writer should pick it: the content decides. */
  when: string;
  /** Whether these cards can be drawn this way. A slide that stops fitting (cards added or removed) goes back to the usual drawing. */
  fits: (cards: Card[]) => boolean;
};

const tagged = (cards: Card[], tag: "with" | "without") => cards.filter((c) => (c.tag ?? "").trim().toLowerCase() === tag).length;

export const LOOKS: Record<Look, LookSpec> = {
  timeline: {
    design: "flow",
    when: "the results happen one after another, in a real order (first this, then that); 2 to 4 results",
    fits: (cards) => cards.length >= 3 && cards.length <= 5,
  },
  crossout: {
    design: "compare",
    when: "each \"with\" line directly replaces one \"without\" line; 1 to 3 pairs, listed pair by pair",
    fits: (cards) => {
      const without = tagged(cards, "without"), withs = tagged(cards, "with");
      return without === withs && without >= 1 && without <= 3 && without + withs === cards.length;
    },
  },
  lit: {
    design: "steps",
    when: "the viewer does these steps in order and should see the whole path while each one is explained; 2 to 5 steps",
    fits: (cards) => cards.length >= 2 && cards.length <= 5,
  },
};

/** The look if it is a real one that suits this design and these cards, otherwise undefined. */
export function validLook(raw: unknown, design: string, cards: Card[]): Look | undefined {
  if (typeof raw !== "string" || !Object.hasOwn(LOOKS, raw)) return undefined;
  const spec = LOOKS[raw as Look];
  return spec.design === design && spec.fits(cards) ? (raw as Look) : undefined;
}

/** The part of the writing instructions that lets the AI choose a look. */
export function lookRules(): string {
  const lines = Object.entries(LOOKS).map(([id, s]) => `  "${s.design}" slides may set "look": "${id}" only when ${s.when}.`).join("\n");
  return `- Looks: some designs can be drawn a second way. Choose by what the slide is saying, never for decoration:
${lines}
  Leave "look" out when the content doesn't call for it. When two slides share a design, don't draw both the same way if the content allows.`;
}
