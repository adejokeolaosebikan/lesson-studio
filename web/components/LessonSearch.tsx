"use client";

import { useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { Lesson } from "@/lib/data";
import { LessonRow } from "@/components/ui";

export default function LessonSearch({ lessons, heading, resumeIds }: { lessons: Lesson[]; heading: string; resumeIds?: string[] }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const query = q.trim().toLowerCase();
  const hits = query
    ? lessons.filter(l => `${l.title} ${l.audience}`.toLowerCase().includes(query))
    : resumeIds ? lessons.filter(l => !resumeIds.includes(l.id)).slice(0, 6) : lessons;
  const reset = () => { setQ(""); input.current?.focus(); };
  return (
    <section aria-label={heading} className="library-list">
      <div className="library-heading">
        <h2 aria-live="polite">{query ? `${hits.length} result${hits.length === 1 ? "" : "s"}` : heading}</h2>
        <div className="library-search">
          <Search size={17} aria-hidden />
          <input ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder="Search lessons" aria-label="Search lessons"
            onKeyDown={e => { if (e.key === "Escape") reset(); }} />
          {q && <button aria-label="Clear search" onClick={reset}><X size={16} /></button>}
        </div>
      </div>
      {hits.length ? (
        <div className="lesson-list">{hits.map(lesson => <LessonRow key={lesson.id} lesson={lesson} />)}</div>
      ) : (
        <div className="library-empty">
          <p>No lessons match “{q}”.</p>
          <button className="studio-action" onClick={reset}>Clear search</button>
        </div>
      )}
    </section>
  );
}
