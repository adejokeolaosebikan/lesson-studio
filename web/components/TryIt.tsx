"use client";

import { useId, useMemo, useState } from "react";
import Slide from "@/components/slide/Slide";
import { normalizeSection } from "@/lib/ai/prompts";
import { DEFAULT_THEME, type Theme } from "@/lib/theme";

const base: Theme = { ...DEFAULT_THEME, name: "Sample", wordmark: { lead: "YOUR", accent: "BRAND" }, footerText: "Your brand" };

// Three looks to try. Each is a real template: the same thing a person builds under Templates.
const LOOKS: { id: string; label: string; theme: Theme }[] = [
  { id: "red", label: "Red", theme: { ...base, colors: { primary: "#C42323", dark: "#000000", panel: "#F2F2F2", text: "#333333", muted: "#6B6B6B", onDarkMuted: "#E7A0A0", line: "#E6E6E6" } } },
  { id: "blue", label: "Blue", theme: { ...base, colors: { primary: "#2F6BEA", dark: "#0B1B3F", panel: "#EEF3FF", text: "#1F2A44", muted: "#6B7690", onDarkMuted: "#AFC4F5", line: "#DCE5F8" } } },
  { id: "green", label: "Green", theme: { ...base, colors: { primary: "#1F9D63", dark: "#0E2A1E", panel: "#EEF7F1", text: "#24362D", muted: "#6B7F73", onDarkMuted: "#A8D9C0", line: "#DAEBE0" } } },
];

const START_POINTS = "Say what you saw, not what you think of the person\nName the effect it had\nAsk what they think before you suggest a fix\nAgree one thing to try next time";

/**
 * A small working copy of the editor for the home page of someone who hasn't made a lesson yet. The slide is the real
 * slide component, so editing the words or switching the look shows exactly what their own lessons do.
 */
export default function TryIt() {
  const [heading, setHeading] = useState("Giving feedback that lands");
  const [points, setPoints] = useState(START_POINTS);
  const [look, setLook] = useState("blue");
  const id = useId();

  const theme = LOOKS.find((l) => l.id === look)?.theme ?? LOOKS[0].theme;
  const content = useMemo(
    () => normalizeSection({ design: "bullets", heading: heading || " ", points: points.split("\n").map((p) => p.trim()).filter(Boolean).slice(0, 5), narration: "" }),
    [heading, points],
  );

  const field = "w-full rounded-xl border border-line bg-white px-3 py-2 text-base outline-none focus:border-blue";

  return (
    <section aria-label="Try the editor" className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-lg font-extrabold">Try it</h2>
        <p className="text-sm text-muted">Change the words or the colour. Your own lessons are edited the same way.</p>
      </div>

      <div className="grid gap-4 rounded-3xl border border-line p-4 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] sm:p-5">
        <div className="grid content-start gap-3">
          <label htmlFor={`${id}-h`} className="grid gap-1 text-sm font-semibold">
            Title
            <input id={`${id}-h`} value={heading} maxLength={60} onChange={(e) => setHeading(e.target.value)} className={field} />
          </label>
          <label htmlFor={`${id}-p`} className="grid gap-1 text-sm font-semibold">
            Points <span className="font-normal text-muted">One per line</span>
            <textarea id={`${id}-p`} value={points} rows={5} maxLength={400} onChange={(e) => setPoints(e.target.value)} className={`${field} resize-none`} />
          </label>
          <div role="radiogroup" aria-label="Colour" className="flex items-center gap-2">
            <span className="mr-1 text-sm font-semibold">Colour</span>
            {LOOKS.map((l) => (
              <input
                key={l.id} type="radio" name={id + "-colour"} checked={look === l.id} aria-label={l.label} onChange={() => setLook(l.id)}
                className={`h-8 w-8 cursor-pointer appearance-none rounded-full border-2 transition ${look === l.id ? "border-ink" : "border-transparent hover:border-line"}`}
                style={{ background: l.theme.colors.primary }}
              />
            ))}
          </div>
        </div>

        <div className="min-w-0 self-start overflow-hidden rounded-2xl border border-line shadow-sm">
          <Slide content={content} theme={theme} />
        </div>
      </div>
    </section>
  );
}
