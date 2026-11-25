"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { Lesson } from "@/lib/data";
import { LessonRow } from "@/components/ui";

export default function LessonSearch({ lessons, heading, showSearch = true }: { lessons: Lesson[]; heading: string; showSearch?: boolean }) {
  const [q, setQ] = useState("");
  const hits = lessons.filter((l) => `${l.title} ${l.audience}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section>
      {showSearch && (
        <label className="mb-6 flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-muted focus-within:border-blue">
          <Search size={18} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search lessons"
            aria-label="Search lessons"
            className="w-full bg-transparent text-ink outline-none placeholder:text-muted"
          />
        </label>
      )}
      <h2 className="mb-4 text-2xl font-extrabold">{heading}</h2>
      {hits.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {hits.map((l) => (
            <LessonRow key={l.id} lesson={l} />
          ))}
        </div>
      ) : (
        <p className="rounded-2xl bg-blue-soft p-5 text-sm text-muted">No lessons match “{q}”.</p>
      )}
    </section>
  );
}
