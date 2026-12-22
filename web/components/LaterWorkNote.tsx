import Link from "next/link";

/**
 * A calm note above the Outline and Slides steps when later work exists, so going back to edit is never a surprise:
 * what happens to the videos already made, and (while a video is being made) why changes are paused.
 */
export default function LaterWorkNote({ videoCount, staleCount, rendering, videoHref }: { videoCount: number; staleCount: number; rendering: boolean; videoHref: string }) {
  if (rendering) {
    return (
      <p role="note" className="rounded-xl bg-[#352a20] px-4 py-3 text-sm text-[#ffdda4]">
        <strong>A video is being made right now.</strong> Changes here wait until it finishes, so the video isn&apos;t made from half-changed slides. You can still read everything.
      </p>
    );
  }
  if (videoCount === 0) return null;
  const videos = `${videoCount} video${videoCount === 1 ? "" : "s"}`;
  return (
    <p role="note" className="rounded-xl border border-line bg-[var(--surface)] px-4 py-3 text-sm text-muted">
      <strong>You&apos;ve already made {videos}.</strong>{" "}
      {staleCount > 0 ? `${staleCount} ${staleCount === 1 ? "was" : "were"} made from earlier versions. ` : ""}
      Changes here don&apos;t alter them. Make a new video when you&apos;re ready.{" "}
      <Link href={videoHref} className="font-semibold text-blue hover:underline">Go to the Video step</Link>
    </p>
  );
}
