import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import NewLessonForm from "@/components/NewLessonForm";

export default function NewLesson() {
  return (
    <div className="authoring-page">
      <div className="authoring-heading">
        <Link href="/lessons" className="authoring-link w-fit"><ArrowLeft size={16} aria-hidden /> Lessons</Link>
        <h1>New lesson</h1>
        <p>Describe what someone should learn in a sentence or two.</p>
      </div>
      <div className="authoring-surface">
        <NewLessonForm />
      </div>
      <Link className="authoring-link w-fit" href="/profile/writing-model">Writing model settings</Link>
    </div>
  );
}
