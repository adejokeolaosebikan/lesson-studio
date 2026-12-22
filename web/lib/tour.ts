// The first-run tour: what each stop points at and says. Plain data, so the wording is easy to test and change.

export type TourStep = {
  /** The element to point at: matches `data-tour="..."` in the page. */
  target: string;
  title: string;
  text: string;
};

export const TOUR_KEY = "lesson-studio-tour-done";

export const TOUR_STEPS: TourStep[] = [
  { target: "start", title: "Start here", text: "Type what you want to teach and select Suggest lesson ideas. You'll get three lesson ideas to choose from." },
  { target: "nav-home", title: "Home", text: "Your lessons in progress, and what to do next on each one." },
  { target: "nav-lessons", title: "Lessons", text: "Every lesson and every video you've made." },
  { target: "nav-new", title: "New", text: "Start another lesson from here, any time." },
  { target: "nav-usage", title: "Usage", text: "How many videos you've made today, and how many you have left." },
  { target: "nav-profile", title: "Profile", text: "Your name and settings. You can take this tour again from here." },
];

/** The steps whose target is on the page right now (the start box only exists on the home page for a new person). */
export function stepsFor(has: (target: string) => boolean): TourStep[] {
  return TOUR_STEPS.filter((s) => has(s.target));
}

/** The step after moving by `delta`, kept inside the list. Returns null when moving past the end (the tour is finished). */
export function moveStep(index: number, delta: 1 | -1, count: number): number | null {
  const next = index + delta;
  if (next >= count) return null;
  return Math.max(0, next);
}
