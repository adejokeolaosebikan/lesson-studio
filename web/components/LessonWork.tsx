"use client";

import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { StepKey } from "@/lib/data";

type Work = { step: StepKey; title: string };
const CurrentWork = createContext<Work | null>(null);
const ReportWork = createContext<Dispatch<SetStateAction<Work | null>> | null>(null);

export function LessonWorkProvider({ children }: { children: ReactNode }) {
  const [work, report] = useState<Work | null>(null);
  // The target may arrive after the router has already tried to follow the fragment.
  useEffect(() => {
    if (window.location.hash !== "#lesson-work") return;
    const target = document.getElementById("lesson-work");
    target?.scrollIntoView({ block: "start" });
    target?.focus({ preventScroll: true });
  }, []);
  return <ReportWork.Provider value={report}><CurrentWork.Provider value={work}>{children}</CurrentWork.Provider></ReportWork.Provider>;
}

export const useLessonWork = () => useContext(CurrentWork);

// A writing request can take a minute. The form knows when it starts, before the server returns its saved activity.
export function useReportLessonWork(pending: boolean, step: StepKey, title: string) {
  const report = useContext(ReportWork);
  useEffect(() => {
    if (!pending || !report) return;
    const work = { step, title };
    report(work);
    return () => report(current => current === work ? null : current);
  }, [pending, report, step, title]);
}
