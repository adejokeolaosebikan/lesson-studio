import { Suspense } from "react";
import { AllLessons } from "@/components/MyLessons";

export default function Lessons() {
  return (
    <div className="library">
      <header className="library-title"><h1>Your lessons</h1></header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-3xl bg-blue-soft" />}>
        <AllLessons />
      </Suspense>
    </div>
  );
}
