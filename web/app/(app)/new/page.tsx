import { TopBar } from "@/components/ui";
import { STEPS } from "@/lib/data";
import NewLessonForm from "@/components/NewLessonForm";

export default function NewLesson() {
  return (
    <div className="grid max-w-2xl gap-6">
      <TopBar back="/" />
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 1 · Idea</p>
        <h1 className="text-3xl font-extrabold">What should this lesson teach?</h1>
        <p className="mt-2 text-muted">Describe the topic in a sentence or two. We will suggest three micro-lesson ideas.</p>
      </div>

      <NewLessonForm />

      <ol className="flex flex-wrap gap-2 pt-2" aria-label="Lesson steps">
        {STEPS.map((s, i) => (
          <li key={s.key} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${i === 0 ? "bg-blue text-white" : "bg-blue-soft text-muted"}`}>
            {i + 1} · {s.label}
          </li>
        ))}
      </ol>
    </div>
  );
}
