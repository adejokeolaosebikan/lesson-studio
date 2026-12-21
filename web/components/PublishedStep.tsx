import DownloadPackage from "./DownloadPackage";
import Link from "next/link";
import VideoDetails, { type VideoFacts } from "@/components/VideoDetails";
import VideoPlayer from "@/components/VideoPlayer";
import type { LessonVideo } from "@/lib/video-data";

/** Step 6: the approved video, ready to download. Choosing a different one happens on the Review step. */
export default function PublishedStep({ video, facts, reviewHref, lessonId, current }: { lessonId: string; current: boolean; video: LessonVideo | null; facts: VideoFacts; reviewHref: string }) {
  return (
    <div className="media-workspace">
      <header className="media-heading"><div>
        <h2>{video ? "Your approved video" : "No video approved yet"}</h2>
        <p className="max-w-xl text-muted">
          {video
            ? "Download a copy to share it, or choose a different version in Review."
            : "Pick the video you like best on the Review step and approve it. It will appear here."}
        </p>
      </div></header>
      {video ? (
        <div className="media-panel grid gap-4">
          <VideoPlayer video={video} />
          <VideoDetails video={video} facts={facts} />
          <div><Link href={reviewHref} className="media-button">Choose a different video</Link></div>
        </div>
      ) : (
        <div className="media-panel grid gap-3">
          <div><Link href={reviewHref} className="media-button" data-primary="true">Go to Review</Link></div>
        </div>
      )}
      <section className="media-panel grid gap-3" aria-label="Lesson handoff">
        <h3 className="font-bold">Lesson handoff</h3>
        {video && current && <p className="text-sm text-muted">The ZIP includes the approved video, guide and file manifest.</p>}
        {video && !current && <p className="text-sm text-muted">Approve a video of the current slides to download a matching package.</p>}
        <div className="media-toolbar">
          <a className="media-button" href={`/export/${lessonId}`}>Export slides and guide</a>
          {video && current && <DownloadPackage lessonId={lessonId} videoId={video.id} />}
        </div>
      </section>
    </div>
  );
}
