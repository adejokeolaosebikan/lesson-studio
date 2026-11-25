import { Download } from "lucide-react";
import type { LessonVideo } from "@/lib/video-data";
import { fmt } from "@/lib/timing";
import { voiceName } from "@/lib/voices";

/**
 * The finished video, played straight from private storage with a link that expires after an hour.
 * A link is created fresh each time the page loads, so an old open tab just needs a reload to play again.
 */
export default function VideoPlayer({ video }: { video: LessonVideo }) {
  return (
    <div className="grid gap-3">
      <video
        controls playsInline preload="metadata" src={video.url}
        className="aspect-video w-full rounded-2xl border border-line bg-black"
      >
        Your browser can&apos;t play this video. Use the download link instead.
      </video>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        {video.seconds != null && <span>{fmt(video.seconds)} long</span>}
        {video.voice && <span>Voice: {voiceName(video.voice)}</span>}
        {video.captions != null && <span>Captions {video.captions ? "on" : "off"}</span>}
        <a href={video.downloadUrl} className="ml-auto inline-flex items-center gap-2 rounded-2xl border border-line px-4 py-2 font-bold text-ink transition hover:bg-blue-soft">
          <Download size={16} aria-hidden /> Download
        </a>
      </div>
    </div>
  );
}
