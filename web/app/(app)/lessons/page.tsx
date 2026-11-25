import { Suspense } from "react";
import { TopBar } from "@/components/ui";
import { AllLessons } from "@/components/MyLessons";

export default function Lessons() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <TopBar back="/" />
      <h1 className="text-3xl font-extrabold">Your lessons</h1>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-3xl bg-blue-soft" />}>
        <AllLessons />
      </Suspense>
    </div>
  );
}
