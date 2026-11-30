"use client";

import { useId, useMemo, useRef, useState } from "react";
import { FileText, Sparkles, StickyNote, X } from "lucide-react";
import { readReferenceFile } from "@/lib/references-read";
import {
  ACCEPTED_TYPES, combineReferences, MAX_REFERENCES, referenceFromPaste, sizeLabel, type Reference,
} from "@/lib/references";

/**
 * "References": skills, plugin files, notes and links the lesson should be written from. Files are read in the browser;
 * what gets sent is one `sources` text field. On the blue home card it uses white-on-blue colours (`tone="blue"`).
 */
export default function ReferencesField({ disabled = false, tone = "plain" }: { disabled?: boolean; tone?: "plain" | "blue" }) {
  const [refs, setRefs] = useState<Reference[]>([]);
  const [paste, setPaste] = useState("");
  const [focused, setFocused] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const id = useId();

  const all = useMemo(() => {
    const note = referenceFromPaste(paste);
    return note ? [...refs, note] : refs;
  }, [refs, paste]);
  const combined = useMemo(() => combineReferences(all), [all]);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setProblem("");
    const found: Reference[] = [];
    const problems: string[] = [];
    for (const f of Array.from(files)) {
      const r = await readReferenceFile(f);
      if ("error" in r) problems.push(r.error);
      else found.push(...r.refs);
    }
    setRefs((current) => {
      const next = [...current, ...found];
      if (next.length > MAX_REFERENCES) problems.push(`You can add up to ${MAX_REFERENCES} references. The rest were left out.`);
      return next.slice(0, MAX_REFERENCES);
    });
    setProblem(problems.join(" "));
    setBusy(false);
    if (picker.current) picker.current.value = "";
  }

  const blue = tone === "blue";
  const field = blue ? "bg-white text-ink placeholder:text-muted" : "border border-line bg-white focus:border-blue";
  const button = blue
    ? "bg-white/20 text-white hover:bg-white/30"
    : "border border-line bg-white text-ink hover:bg-blue-soft";
  const subtle = blue ? "text-white/80" : "text-muted";
  const chip = blue ? "bg-white text-ink" : "border border-line bg-white";

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <input type="hidden" name="sources" value={combined.text} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button" disabled={disabled || busy || refs.length >= MAX_REFERENCES} onClick={() => picker.current?.click()}
          className={`rounded-full px-3.5 py-2 text-sm font-medium transition disabled:opacity-60 ${button}`}
        >
          {busy ? "Reading…" : "Add a skill or file"}
        </button>
        <span className={`text-xs ${subtle}`}>SKILL.md, a skill or plugin .zip, .md or .txt</span>
        <input
          ref={picker} type="file" multiple accept={ACCEPTED_TYPES} className="sr-only" tabIndex={-1} aria-label="Choose skill or text files"
          onChange={(e) => void addFiles(e.target.files)}
        />
      </div>

      {refs.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label="Added references">
          {refs.map((r) => (
            <li key={r.id} className={`flex items-center gap-3 rounded-2xl px-3 py-2 text-sm ${chip}`}>
              <span aria-hidden className="text-blue">
                {r.kind === "skill" ? <Sparkles size={18} /> : r.kind === "note" ? <StickyNote size={18} /> : <FileText size={18} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{r.name}</span>
                <span className="block truncate text-xs text-muted">
                  {r.kind === "skill" ? "Skill" : "File"} · {sizeLabel(r.text)}{r.detail ? ` · ${r.detail}` : ""}
                </span>
              </span>
              <button
                type="button" disabled={disabled} aria-label={`Remove ${r.name}`}
                onClick={() => setRefs((cur) => cur.filter((x) => x.id !== r.id))}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-blue-soft hover:text-ink"
              >
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <label htmlFor={`${id}-paste`} className={`text-sm font-medium ${blue ? "text-white" : "text-ink"}`}>Material for the lesson <span className={`font-normal ${subtle}`}>(optional)</span></label>
      <textarea
        id={`${id}-paste`} rows={focused || paste ? 5 : 1} disabled={disabled} value={paste} onChange={(e) => setPaste(e.target.value)}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        placeholder={"Paste an article, notes or a policy"}
        className={`w-full rounded-2xl p-3 text-base outline-none ${field}`}
      />

      {problem && <p role="alert" className={`text-sm ${blue ? "rounded-2xl bg-white px-3 py-2 text-[#b0281f]" : "text-[#b0281f]"}`}>{problem}</p>}
      {combined.trimmed && (
        <p className={`text-xs ${subtle}`}>
          That&apos;s more than fits. The lesson will use the first part of each reference.
        </p>
      )}
      {all.length > 0 && !combined.trimmed && (
        <p className={`text-xs ${subtle}`}>The lesson will be written from {all.length === 1 ? "this" : `these ${all.length}`}.</p>
      )}
    </div>
  );
}
