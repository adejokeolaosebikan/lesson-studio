import ReviewActions from "@/components/ReviewActions";
import VideoDetails, { type VideoFacts } from "@/components/VideoDetails";
import VideoPlayer from "@/components/VideoPlayer";
import type { LessonVideo } from "@/lib/video-data";

/** Step 5: watch the finished video, then approve it or make it again. */
export default function ReviewStep({ lessonId, video, facts }: { lessonId: string; video: LessonVideo | null; facts: VideoFacts }) {
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 5 · Review</p>
        <h2 className="text-2xl font-extrabold">Watch your video</h2>
      </div>
      {video ? (
        <>
          <VideoPlayer video={video} />
          <VideoDetails video={video} facts={facts} />
        </>
      ) : (
        <p className="rounded-2xl bg-[#fff2d6] px-4 py-3 text-sm text-[#8e5b00]">
          The video file couldn&apos;t be found or opened. Reload the page. If it still doesn&apos;t show, choose “Make it again”.
        </p>
      )}
      <ReviewActions lessonId={lessonId} />
    </div>
  );
}
