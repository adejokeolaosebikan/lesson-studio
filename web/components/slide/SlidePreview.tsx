"use client";

import { useState } from "react";
import Slide from "@/components/slide/Slide";
import { DESIGNS, type SlideContent } from "@/lib/designs";

const SAMPLES: { id: string; label: string; content: SlideContent }[] = [
  { id: "cover", label: "Cover", content: { design: "cover", heading: "Feedback that actually lands", subtitle: "A 90-second lesson for new team leads." } },
  {
    id: "columns", label: DESIGNS.columns.label,
    content: {
      design: "columns", heading: "Say it so it sticks", subtitle: "Two moves that change the reply",
      cards: [
        { title: "Before you speak", items: ["Decide the one outcome you want", "Pick a recent, specific example", "Check you have the facts right"] },
        { title: "While you speak", items: ["Describe what you saw, not who they are", "Ask what they make of it", "Stop and listen for the answer"] },
      ],
    },
  },
  {
    id: "steps", label: DESIGNS.steps.label,
    content: {
      design: "steps", heading: "Five steps to a better stand-up", subtitle: "Ten minutes, every day",
      cards: [
        { body: "Start on time, even if people are missing, so the habit holds." },
        { body: "Each person shares what changed since yesterday, in one sentence." },
        { body: "Name anything that blocks you and who could help." },
        { body: "Park deep dives for after the meeting with the people involved." },
        { body: "Write down actions with an owner and a date before you leave." },
      ],
    },
  },
  {
    id: "cards", label: DESIGNS.cards.label,
    content: {
      design: "cards", heading: "Why feedback gets ignored", subtitle: "Three common reasons",
      cards: [
        { title: "Too vague", body: "“Be more proactive” gives the listener nothing they can act on tomorrow." },
        { title: "Too late", body: "Feedback weeks after the moment feels like a verdict, not help." },
        { title: "Too much", body: "A list of ten points means they remember none. Pick one." },
      ],
    },
  },
  {
    id: "checklists", label: DESIGNS.checklists.label,
    content: {
      design: "checklists", heading: "Before you hit send", subtitle: "A quick check for every email",
      cards: [
        { title: "Content", items: ["The ask is in the first line", "Five sentences or fewer", "One clear deadline", "Facts double-checked"] },
        { title: "Tone", items: ["Polite and direct", "No hidden sarcasm", "Names spelled right", "Ends with thanks"] },
      ],
      note: "If you would not say it face to face, rewrite it.",
    },
  },
  {
    id: "numbered-list", label: DESIGNS["numbered-list"].label,
    content: {
      design: "numbered-list", heading: "What we will cover",
      cards: [
        { title: "Why it matters", body: "The cost of unclear feedback", tag: "0:15" },
        { title: "The outcome first", body: "Open with what you want to change", tag: "0:30" },
        { title: "One behaviour", body: "Describe what you saw, not the person", tag: "0:45" },
        { title: "Ask, don't tell", body: "Invite their view before yours", tag: "1:00" },
        { title: "Agree the next step", body: "Finish with who does what by when", tag: "1:15" },
      ],
    },
  },
  {
    id: "flow", label: DESIGNS.flow.label,
    content: {
      design: "flow", heading: "What you get back", subtitle: "One transcript in, three parts out. No rewatching.",
      cards: [
        { title: "Meeting transcript", body: "The full text of the call" },
        { title: "Action items", body: "Each with an owner and a due date" },
        { title: "Decisions", body: "Only the firm ones" },
        { title: "Summary", body: "Exactly three sentences" },
      ],
    },
  },
  {
    id: "compare", label: DESIGNS.compare.label,
    content: {
      design: "compare", heading: "Stop rewatching recordings", subtitle: "Everything you need is in the transcript.",
      cards: [
        { title: "Rewatching a full recording to find the next steps", tag: "without" },
        { title: "Claude reads the whole transcript in full", tag: "with" },
        { title: "Action items spread across memory and scattered notes", tag: "without" },
        { title: "Action items, decisions and summary in one place", tag: "with" },
      ],
    },
  },
  {
    id: "command", label: DESIGNS.command.label,
    content: {
      design: "command", heading: "Install commit-commands", subtitle: "Two commands, typed in Claude Code",
      cards: [
        { title: "Add the marketplace", body: "/plugin marketplace add anthropics/claude-plugins-official" },
        { title: "Install the plugin", body: "/plugin install commit-commands@claude-plugins-official" },
        { title: "Use it on your changes", body: "/commit" },
      ],
    },
  },
  {
    id: "chat", label: DESIGNS.chat.label,
    content: {
      design: "chat", heading: "How a debrief gets made", subtitle: "Say it in plain words. Any of these works.",
      cards: [
        { body: "Debrief my latest transcript" },
        { title: "Debriefing Acme quarterly review", body: "Transcript from Oct 12.", items: ["Summary: the pilot starts in November", "Decisions: the pilot starts in November", "Action items: Richard sends the proposal first"] },
      ],
    },
  },
  { id: "bullets", label: "Plain bullets (fallback)", content: { design: "bullets", heading: "Recap", points: ["Lead with the outcome", "Name one behaviour", "Agree the next step", "Try it this week"] } },
];

export default function SlidePreview() {
  const [id, setId] = useState("cards");
  const sample = SAMPLES.find((s) => s.id === id)!;
  const total = sample.content.cards?.length ?? 0;
  const [reveal, setReveal] = useState(99);
  const [note, setNote] = useState(true);

  return (
    <div className="grid gap-5">
      <div role="group" aria-label="Design" className="flex flex-wrap gap-2">
        {SAMPLES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === id}
            onClick={() => { setId(s.id); setReveal(99); setNote(true); }}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${s.id === id ? "bg-blue text-white" : "bg-blue-soft text-ink hover:bg-blue/10"}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-line card-shadow">
        <Slide content={sample.content} reveal={reveal} showNote={note} page={3} />
      </div>

      {total > 0 && (
        <div className="grid gap-3 rounded-2xl bg-blue-soft p-4 text-sm">
          <label className="flex items-center gap-3 font-semibold">
            Cards shown
            <input type="range" min={0} max={total} step={0.05} value={Math.min(reveal, total)} onChange={(e) => setReveal(Number(e.target.value))} className="flex-1 accent-blue" />
            <span className="w-12 text-right">{Math.min(reveal, total).toFixed(2).replace(/\.?0+$/, "")} / {total}</span>
          </label>
          {sample.content.note && (
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} className="accent-blue" /> Show the tip bar
            </label>
          )}
          <p className="text-muted">In the video, each card fades in when the voice first says one of its key words.</p>
        </div>
      )}
    </div>
  );
}
