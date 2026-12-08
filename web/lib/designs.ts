// Slide designs, taken from the Found42 brand template (Video Gen Pipeline/templates/brand.pptx).
// Same shape the artifact's `designs` used, so prompts and editor limits work from this one table.
// Word limits are first estimates from the template's text box sizes; calibrate them by rendering.

import type { Overrides } from "@/lib/element-style";
import type { Extra } from "@/lib/extras";

export type DesignKind = "columns" | "steps" | "cards" | "checklists" | "numbered-list";

export type Card = { title?: string; body?: string; items?: string[]; tag?: string };

export type SlideContent = {
  design: DesignKind | "cover" | "bullets";
  heading: string;
  subtitle?: string;
  cards?: Card[];
  note?: string;
  points?: string[]; // fallback bullets
  narration?: string;
  /** Per-element styling the user applied in the editor (colour, size, icon, position). See lib/element-style.ts. */
  overrides?: Overrides;
  /** The slide's background colour (a 6-digit hex), when the user changed it from the template's white. */
  background?: string;
  /** Text boxes, shapes and images the user added on top of the layout. See lib/extras.ts. */
  extras?: Extra[];
  /** A screenshot was asked for on this slide (see lib/shots.ts). Unless it was skipped, the text keeps to the left half. */
  shot?: { skipped?: boolean };
};

export type DesignSpec = {
  kind: DesignKind;
  label: string;
  units: number; // most cards the design holds
  roles: { title?: { maxWords: number }; body?: { maxWords: number }; items?: { count: number; maxWords: number }; number?: boolean; tag?: boolean };
  headingMaxWords: number;
  subtitleMaxWords?: number;
  noteMaxWords?: number;
  describe: string;
};

export const DESIGNS: Record<DesignKind, DesignSpec> = {
  columns: {
    kind: "columns", label: "Statement with two columns", units: 2,
    roles: { title: { maxWords: 3 }, items: { count: 3, maxWords: 18 } },
    headingMaxWords: 4, subtitleMaxWords: 8,
    describe: "a short statement on the left and two columns, each with a title and 3 short points",
  },
  steps: {
    kind: "steps", label: "Numbered steps", units: 5,
    roles: { body: { maxWords: 22 }, number: true },
    headingMaxWords: 5, subtitleMaxWords: 10,
    describe: "up to 5 numbered steps, each a sentence or two, shown one after another",
  },
  cards: {
    kind: "cards", label: "Cards", units: 3,
    roles: { title: { maxWords: 3 }, body: { maxWords: 20 } },
    headingMaxWords: 6, subtitleMaxWords: 10,
    describe: "up to 3 cards, each with an icon, a short title and a short paragraph",
  },
  checklists: {
    kind: "checklists", label: "Checklists with a tip", units: 2,
    roles: { title: { maxWords: 3 }, items: { count: 4, maxWords: 6 } },
    headingMaxWords: 6, subtitleMaxWords: 10, noteMaxWords: 14,
    describe: "two checklists of 4 ticked items, with one tip bar underneath",
  },
  "numbered-list": {
    kind: "numbered-list", label: "Numbered list", units: 5,
    roles: { title: { maxWords: 4 }, body: { maxWords: 12 }, tag: true, number: true },
    headingMaxWords: 4,
    describe: "up to 5 numbered rows, each with a title, one line of text and an optional tag",
  },
};

export const DESIGN_IDS = Object.keys(DESIGNS) as DesignKind[];

/** Rules block for the outline prompt, built from the table above (replaces the artifact's designRules). */
export function designRules(): string {
  return DESIGN_IDS.map((id) => {
    const d = DESIGNS[id];
    return `  ${id} ${d.label}: heading max ${d.headingMaxWords} words${d.subtitleMaxWords ? `, subtitle max ${d.subtitleMaxWords} words` : ""}; ${d.describe}.`;
  }).join("\n");
}
