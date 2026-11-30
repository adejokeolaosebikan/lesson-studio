// The words for the first-visit home page and the "new lesson" starting points. House style: short, plain, the way a
// colleague would say it. Say who does what (you or the app) and how long it takes. No slogans, no lists of three adjectives.

/** Short pills next to the topic box. Tapping one puts the full sentence in the box, ready to edit. */
export const TOPIC_IDEAS = [
  { label: "Feedback", text: "How new team leads can give feedback that actually lands" },
  { label: "Team meetings", text: "How to run a short, useful team meeting" },
  { label: "Clear emails", text: "A beginner's guide to writing a clear email" },
  { label: "Onboarding", text: "How to onboard a new teammate in their first week" },
  { label: "Refund policy", text: "Explaining our refund policy to customers" },
  { label: "Time habits", text: "Five habits for managing your time at work" },
] as const;

/** The three stages of a lesson, shown as small cards on the first-visit home page. */
export const STAGES: readonly { icon: "idea" | "edit" | "video"; title: string }[] = [
  { icon: "idea", title: "Pick an idea" },
  { icon: "edit", title: "Edit the script" },
  { icon: "video", title: "Make the video" },
];

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** What is free, with the real daily allowance, in words: "You can create three free videos daily." */
export const freeLine = (videosPerDay: number) => {
  const n = Math.max(0, Math.round(videosPerDay));
  return `You can create ${WORDS[n] ?? n} free video${n === 1 ? "" : "s"} daily.`;
};
