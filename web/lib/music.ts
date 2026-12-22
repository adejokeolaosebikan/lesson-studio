import type { LessonSettings } from "./timing";

export const musicEnabled = () => process.env.NEXT_PUBLIC_BACKGROUND_MUSIC === "1";

// Old lessons can have music=true by default. Only an explicit track is an opt-in.
export function musicSettings({ music, musicTrack, musicLevel = 2 }: Partial<LessonSettings> & { musicTrack?: "studio"; musicLevel?: number }) {
  if (musicEnabled() && music === true && musicTrack === "studio" &&
      typeof musicLevel === "number" && musicLevel >= 1 && musicLevel <= 20) {
    return { music: true, musicTrack, musicLevel } as const;
  }
  return { music: false, musicTrack: undefined, musicLevel: undefined } as const;
}
