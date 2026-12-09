"use client";

import { useId, useState } from "react";
import { Check, MessageSquare } from "lucide-react";
import { Lesson, STEPS, fmtDuration, stageIndex } from "@/lib/data";

const TABS = ["About", "Script", "Slides", "Comments"] as const;

export default function LessonTabs({ lesson }: { lesson: Lesson }) {
  const id = useId();
  const [tab, setTab] = useState<(typeof TABS)[number]>("About");
  const now = stageIndex(lesson.stage);
  const times = lesson.slideTitles.map((_, i) => lesson.slideTitles.slice(0, i).reduce((sum, s) => sum + s.sec, 0));

  return (
    <div>
      <div role="tablist" aria-label="Lesson sections" className="flex flex-wrap gap-x-4 gap-y-2 sm:gap-x-6 border-b border-line">
        {TABS.map((name) => (
          <button
            key={name}
            role="tab"
            id={id + name} aria-controls={id + "-panel"} tabIndex={name === tab ? 0 : -1}
            onKeyDown={event => {
              const i = TABS.indexOf(name);
              const next = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              setTab(TABS[next]);
              document.getElementById(id + TABS[next])?.focus();
            }}
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`-mb-px border-b-2 pb-3 text-sm font-semibold transition ${
              tab === name ? "border-blue text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={id + "-panel"} aria-labelledby={id + tab} tabIndex={0} className="pt-5">
        {tab === "About" && (
          <div className="grid gap-8">
            <p className="max-w-2xl leading-relaxed text-ink/80">{lesson.summary}</p>
            <div>
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-2xl font-extrabold">Overview</h2>
                <span className="text-sm text-muted">{STEPS.length} steps</span>
              </div>
              <ol className="grid gap-3">
                {STEPS.map((s, i) => {
                  const state = i < now ? "done" : i === now ? "now" : "todo";
                  return (
                    <li key={s.key} className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4">
                      <span
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold ${
                          state === "done" ? "bg-[#e3f5ec] text-ok" : state === "now" ? "bg-blue text-white" : "bg-blue-soft text-muted"
                        }`}
                      >
                        {state === "done" ? <Check size={18} /> : i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{s.label}</p>
                        <p className="truncate text-sm text-muted">{s.hint}</p>
                      </div>
                      <span className="text-xs font-semibold text-muted">
                        {state === "done" ? "Done" : state === "now" ? "Current" : "Up next"}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        )}

        {tab === "Script" && (
          <div className="grid gap-3">
            <p className="text-sm text-muted">
              {lesson.scriptWords} words · {fmtDuration(lesson.durationSec)} · voice {lesson.voice}
            </p>
            {lesson.slideTitles.map((s, i) => (
              <div key={s.title} className="rounded-2xl border border-line p-4">
                <p className="text-xs font-semibold text-blue">Slide {i + 1}</p>
                <p className="font-bold">{s.title}</p>
                <p className="mt-1 text-sm text-muted">{lesson.narrations?.[i] || "Voiceover text appears here once the script is written."}</p>
              </div>
            ))}
          </div>
        )}

        {tab === "Slides" && (
          <ul className="grid gap-3">
            {lesson.slideTitles.map((s, i) => (
              <li key={s.title} className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4">
                <span className="grid h-12 w-20 shrink-0 place-items-center rounded-xl bg-blue-soft text-xs font-bold text-blue">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{s.title}</p>
                  <p className="text-sm text-muted">{fmtDuration(times[i])} – {fmtDuration(times[i] + s.sec)}</p>
                </div>
                <button aria-label={`Comment on slide ${i + 1}`} className="grid h-10 w-10 place-items-center rounded-full text-blue hover:bg-blue-soft">
                  <MessageSquare size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {tab === "Comments" && (
          <p className="rounded-2xl bg-blue-soft p-5 text-sm text-muted">
            Highlight text on a slide and leave a comment. The AI will suggest a change you can accept or undo. Nothing here yet.
          </p>
        )}
      </div>

    </div>
  );
}
