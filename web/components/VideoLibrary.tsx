import "./review.css";
import { ShareDraft } from "./DraftReview";
import { draftReviews } from "@/lib/draft-reviews";
import Link from "next/link";
import { CheckCircle2, Film, Plus, Scissors } from "lucide-react";
import VideoCardActions from "@/components/VideoCardActions";
import VideoDetails, { type VideoFacts } from "@/components/VideoDetails";
import VideoPlayer from "@/components/VideoPlayer";
import ApprovalBox from "@/components/ApprovalBox";
import { isStale } from "@/lib/lesson-steps";
import type { Role } from "@/lib/lesson-roles";
import type { ApprovalRequest } from "@/lib/sharing-data";
import type { LessonVideo } from "@/lib/video-data";

const badge = "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold";

/**
 * Step 5: every video made for the lesson, newest first. Watch them, then approve the one you want. Nothing is lost by
 * making another: all videos stay here until you delete them.
 */
export default async function VideoLibrary({
  lessonId, videos, approvedId, planRev, facts, rendering, makeHref, role = "owner", userId = "", requests = [], names = {},
}: { role?: Role; userId?: string; requests?: ApprovalRequest[]; names?: Record<string, string>; lessonId: string; videos: LessonVideo[]; approvedId: string | null; planRev: number | null | undefined; facts: VideoFacts; rendering: boolean; makeHref: string }) {
  const reviews = await draftReviews(false, lessonId);
  return (
    <div className="media-workspace">
      <header className="media-heading">
        <div>
          <h2>Your videos</h2>
          <p>Review each version and approve the one you want to publish.</p>
        </div>
        <Link href={makeHref} className="media-button">
          <Plus size={18} aria-hidden /> Video settings
        </Link>
      </header>

      {rendering && (
        <p role="note" className="rounded-2xl bg-blue-soft px-4 py-3 text-sm">A new video is being made. It will appear here when it is ready.</p>
      )}

      {videos.length === 0 ? (
        <div className="media-panel grid justify-items-start gap-3">
          <Film size={21} className="text-muted" aria-hidden />
          <p className="font-bold">No videos yet</p>
          <p className="text-sm text-muted">Set the narration and captions on the Video step to make your first version.</p>
          <div><Link href={makeHref} className="media-button" data-primary="true">Go to Video</Link></div>
        </div>
      ) : (
        <ol className="media-list" aria-label="Videos">
          {videos.map((v, i) => {
            const approved = v.id === approvedId;
            const reviewer = reviews?.find(r => r.id === v.id);
            const stale = isStale(v.plan_rev, planRev);
            const made = Object.keys(names).length > 1; // name the maker only when more than one person works on the lesson
            const n = videos.length - i; // numbered in the order they were made
            const open = requests.find(r => r.state === "pending") ?? null;
            const forThis = requests.filter(r => r.video_id === v.id);
            const pendingHere = open?.video_id === v.id ? open : null;
            const answered = forThis.find(r => r.state !== "pending") ?? null;
            const canDelete = role === "owner" || (role === "editor" && !!userId && v.made_by === userId);
            return (
              <li key={v.id} className="media-panel grid gap-4" data-approved={approved}>
                <div className="media-toolbar">
                  <h3 className="text-base font-bold">Video {n}</h3>
                  {i === 0 && <span className={`${badge} bg-blue-soft text-blue`}>Latest</span>}
                  {approved && <span className={`${badge} bg-[#187348] text-white`}><CheckCircle2 size={14} aria-hidden /> Approved</span>}
                  {stale && <span className={`${badge} bg-warn/10 text-warn`}>Earlier slides</span>}
                  {(role === "owner" || role === "editor") && (v.hasSource || (v.plan_rev != null && v.plan_rev === planRev)) &&
                    <Link href={`/editor/${lessonId}/${v.id}`} className="media-button ms-auto">
                      <Scissors size={16} aria-hidden />Edit video
                    </Link>}
                </div>
                {stale && <p className="text-sm text-muted">The script or slides changed after this video was made. It still plays, downloads and can be approved.</p>}
                <VideoPlayer video={v} showDownload={false} />
                {role !== "commenter" && <ApprovalBox lessonId={lessonId} videoId={v.id} role={role} userId={userId} approvedId={approvedId} approved={approved} stale={stale}
                  pending={pendingHere} answered={answered} anotherPending={!!open && !pendingHere} requesterName={pendingHere ? names[pendingHere.requested_by] ?? "An editor" : ""} />}
                <VideoCardActions canApprove={role === "owner"} canDelete={canDelete} approvedId={approvedId} shared={reviewer?.review} lessonId={lessonId} videoId={v.id} approved={approved} downloadUrl={v.downloadUrl} />
                {role === "owner" && reviews && !approved && <ShareDraft id={v.id} reviewer={reviewer} />}
                <VideoDetails video={v} facts={facts} />
                {made && v.made_by && names[v.made_by] && <p className="break-words text-xs text-muted">Made by {names[v.made_by]}{v.made_by === userId ? " (you)" : ""}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
