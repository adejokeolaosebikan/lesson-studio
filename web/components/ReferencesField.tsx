"use client";

import { useId, useMemo, useRef, useState } from "react";
import { FileText, Sparkles, StickyNote, X } from "lucide-react";
import { readReferenceFile, readReferenceFolder } from "@/lib/references-read";
import {
  ACCEPTED_TYPES, combineReferences, MAX_REFERENCES, referenceFromPaste, sizeLabel, type Reference,
} from "@/lib/references";

/**
 * "References": skills, plugin files, notes and links the lesson should be written from. Files are read in the browser;
 * what gets sent is one `sources` text field. On the blue home card it uses white-on-blue colours (`tone="blue"`).
 */
export default function ReferencesField({ disabled = false, tone = "plain", onBusy }: { onBusy: (busy: boolean) => void; disabled?: boolean; tone?: "plain" | "blue" }) {
  const [refs, setRefs] = useState<Reference[]>([]);
  const [paste, setPaste] = useState("");
  const [focused, setFocused] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const id = useId();

  const all = useMemo(() => {
    const note = referenceFromPaste(paste);
    return note ? [...refs, note] : refs;
  }, [refs, paste]);
  const combined = useMemo(() => combineReferences(all), [all]);

  async function addFiles(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length || busy || disabled) return;
    setBusy(true);
    onBusy(true);
    setProblem("");
    try {
      const next = [...refs];
      const problems: string[] = [];
      const collect = (result: Awaited<ReturnType<typeof readReferenceFile>>) => {
        if ("error" in result) problems.push(result.error);
        else next.push(...result.refs);
      };
      if (input === folder.current) collect(await readReferenceFolder(files));
      else {
        for (const file of files.slice(0, MAX_REFERENCES)) {
          collect(await readReferenceFile(file));
          if (next.length > MAX_REFERENCES) break;
        }
      }
      if (next.length > MAX_REFERENCES || (input !== folder.current && files.length > MAX_REFERENCES)) {
        problems.push(`You can add up to ${MAX_REFERENCES} references. The rest were left out.`);
      }
      setRefs(next.slice(0, MAX_REFERENCES));
      setProblem(problems.join(" "));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  /** Reads a public GitHub skill or plugin repository (README, SKILL.md, plugin files) and adds what it finds as references. */
  async function addFromGithub() {
    if (!address.trim() || busy || disabled || refs.length >= MAX_REFERENCES) return;
    setBusy(true);
    onBusy(true);
    setProblem("");
    try {
      const res = await fetch("/api/github-source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
      const data = (await res.json().catch(() => ({}))) as { refs?: Reference[]; error?: string };
      if (!res.ok || !data.refs) { setProblem(data.error ?? "Couldn't read that repository."); return; }
      const found = data.refs;
      setRefs((current) => {
        const known = new Set(current.map((r) => r.id));
        return [...current, ...found.filter((r) => !known.has(r.id))].slice(0, MAX_REFERENCES);
      });
      setAddress("");
    } catch {
      setProblem("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  const blue = tone === "blue";
  const field = blue ? "bg-white text-ink placeholder:text-muted" : "border border-line bg-white focus:border-blue";
  const button = blue
    ? "bg-blue-deep text-white hover:bg-ink"
    : "border border-line bg-white text-ink hover:bg-blue-soft";
  const subtle = blue ? "text-white" : "text-muted";
  const chip = blue ? "bg-white text-ink" : "border border-line bg-white";

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      {!combined.trimmed && refs.length === 1 && refs[0].release &&
        <input type="hidden" name="release" value={JSON.stringify(refs[0].release)} />}
      <input type="hidden" name="sources" value={combined.text} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button" disabled={disabled || busy || refs.length >= MAX_REFERENCES} onClick={() => picker.current?.click()}
          className={`rounded-full px-3.5 py-2 text-sm font-medium transition disabled:opacity-60 ${button}`}
        >
          {busy ? "Reading…" : "Add a skill or file"}
        </button>
        <button type="button" disabled={disabled || busy || refs.length >= MAX_REFERENCES} onClick={() => folder.current?.click()}
          className={`rounded-full px-3.5 py-2 text-sm font-medium transition disabled:opacity-60 ${button}`}>
          Add a folder
        </button>
        <input ref={folder} type="file" {...{ webkitdirectory: "" }} className="sr-only" tabIndex={-1}
          aria-label="Choose a skill or plugin folder" onChange={e => void addFiles(e.currentTarget)} />
        <span className={`text-xs ${subtle}`}>SKILL.md, .skill, plugin ZIP, Skill Swap JSON, Markdown or text</span>
        <input
          ref={picker} type="file" multiple accept={ACCEPTED_TYPES} className="sr-only" tabIndex={-1} aria-label="Choose skill or text files"
          onChange={(e) => void addFiles(e.currentTarget)}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text" value={address} disabled={disabled || busy} aria-label="GitHub address of a skill or plugin"
          onChange={(e) => setAddress(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addFromGithub(); } }}
          placeholder="Or paste a GitHub link: owner/repo"
          className={`min-w-0 flex-1 rounded-full px-3.5 py-2 text-sm outline-none ${field}`}
        />
        <button
          type="button" disabled={disabled || busy || !address.trim() || refs.length >= MAX_REFERENCES} onClick={() => void addFromGithub()}
          className={`rounded-full px-3.5 py-2 text-sm font-medium transition disabled:opacity-60 ${button}`}
        >
          {busy ? "Reading…" : "Read it from GitHub"}
        </button>
      </div>

      {refs.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label="Added references">
          {refs.map((r) => (
            <li key={r.id} className={`flex items-center gap-3 rounded-2xl px-3 py-2 text-sm ${chip}`}>
              <span aria-hidden className="text-blue">
                {r.kind === "skill" ? <Sparkles size={18} /> : r.kind === "note" ? <StickyNote size={18} /> : <FileText size={18} />}
              </span>
              <span className="min-w-0 flex-1">
                <details>
                  <summary className="cursor-pointer break-words font-semibold">{r.name}</summary>
                  <span className="mt-2 block max-h-44 overflow-auto whitespace-pre-wrap break-words text-sm font-normal">
                    {r.detail && r.detail + "\n"}{r.text}
                  </span>
                </details>
                <span className="block truncate text-xs text-muted">
                  {r.kind === "skill" ? "Skill" : r.kind === "note" ? "Facts" : "File"} · {sizeLabel(r.text)}
                </span>
              </span>
              <button
                type="button" disabled={disabled || busy} aria-label={`Remove ${r.name}`}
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
          Only part of the material fits. The lesson will use {combined.included} of {all.length} references and may shorten them.
        </p>
      )}
      {all.length > 0 && !combined.trimmed && (
        <p className={`text-xs ${subtle}`}>{all.length === 1 ? "One reference added." : `${all.length} references added.`}</p>
      )}
    </div>
  );
}
