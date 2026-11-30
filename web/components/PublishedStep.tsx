import VideoDetails, { type VideoFacts } from "@/components/VideoDetails";
import VideoPlayer from "@/components/VideoPlayer";
import type { LessonVideo } from "@/lib/video-data";

/** Step 6: the finished video. Here "published" means final and kept safely in the user's account. */
export default function PublishedStep({ video, facts }: { video: LessonVideo | null; facts: VideoFacts }) {
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 6 · Published</p>
        <h2 className="text-2xl font-extrabold">Your video is finished</h2>
        <p className="text-muted">It is stored privately in your account, and only you can open it. Download it to share it.</p>
      </div>
      {video ? (
        <>
          <VideoPlayer video={video} />
          <VideoDetails video={video} facts={facts} />
        </>
      ) : (
        <p className="rounded-2xl bg-[#fff2d6] px-4 py-3 text-sm text-[#8e5b00]">The video file couldn&apos;t be found or opened. Reload the page.</p>
      )}
      <p className="rounded-2xl bg-[#f1f3f7] px-4 py-3 text-sm text-ink/80">
        <strong>Not built yet:</strong> sharing a public link and exporting to Google Drive. For now, download the file.
      </p>
    </div>
  );
}
