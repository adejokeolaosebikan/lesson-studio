import { Download } from "lucide-react";
import type { LessonVideo } from "@/lib/video-data";

/**
 * The finished video, played straight from private storage with a link that expires after an hour.
 * A link is created fresh each time the page loads, so an old open tab just needs a reload to play again.
 */
export default function VideoPlayer({ video, showDownload = true }: { video: LessonVideo; showDownload?: boolean }) {
  return (
    <div className="grid gap-3">
      <video
        controls playsInline preload="metadata" src={video.url}
        className="media-screen aspect-video"
      >
        Your browser can&apos;t play this video. Use Download MP4 to save it.
      </video>
      {showDownload && <div className="media-toolbar">
        <a href={video.downloadUrl} className="media-button">
          <Download size={16} aria-hidden /> Download MP4
        </a>
      </div>}
    </div>
  );
}
