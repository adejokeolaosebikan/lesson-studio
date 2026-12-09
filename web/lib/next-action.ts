import type { StepKey } from "@/lib/data";

// What the person should do next on a lesson, in a few plain words. One place for the wording, so the banner on a lesson
// and the cards on the home page always say the same thing. House style: short, direct, say what comes after.

export type NextAction = {
  /** What to do, as a short label: "Check the slides". */
  label: string;
  /** One line on how, and what happens next. */
  hint: string;
};

type Facts = {
  /** Ideas have been suggested (Idea step). */
  hasProposals?: boolean;
  /** A script has been written (Outline step). */
  hasPlan?: boolean;
  /** A video is approved (Published step). */
  approved?: boolean;
};

/** The next thing to do for a lesson that has reached `stage`. */
export function nextAction(stage: StepKey, { hasProposals = true, hasPlan = true, approved = true }: Facts = {}): NextAction {
  switch (stage) {
    case "idea":
      return hasProposals
        ? { label: "Pick an idea", hint: "Choose one of the three, then approve it. The script comes next." }
        : { label: "Get ideas", hint: "Press Suggest ideas to get three to choose from." };
    case "outline":
      return hasPlan
        ? { label: "Check the script", hint: "Read it, fix what you don't like, then approve it. Slides come next." }
        : { label: "Set the length", hint: "Choose how long it should be, then write the script." };
    case "slides":
      return { label: "Check the slides", hint: "Edit them or ask the AI for changes, then approve. Next you pick a voice." };
    case "video":
      return { label: "Make the video", hint: "Pick a voice, then press Make the video. You can watch it on the Review step when it is ready." };
    case "review":
      return { label: "Watch the video", hint: "Approve the one you like, or make another." };
    case "published":
      return approved
        ? { label: "Download it", hint: "Your video is ready to download." }
        : { label: "Choose a video", hint: "Approve the one you like on the Review step." };
  }
}
