"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { canShareTab, grabFrame, shareProblem, startShare, stopShare, type TabShare } from "@/lib/tab-capture";

/**
 * Share a browser tab once, then take a still picture of it as often as needed (see lib/tab-capture.ts).
 * `grab` returns the picture as a file, or null after telling `onProblem` why not.
 */
export function useTabShare(onProblem: (message: string) => void) {
  const share = useRef<TabShare | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  // Only the browser knows whether it can share a tab; the server's answer is "no", so both agree on the first draw.
  const canShare = useSyncExternalStore(() => () => {}, canShareTab, () => false);
  useEffect(() => () => stopShare(share.current), []);

  const stop = () => { stopShare(share.current); share.current = null; setStream(null); };
  const start = async () => {
    try {
      const s = await startShare();
      share.current = s;
      setStream(s.stream);
      // The person can also stop from the browser's own "Stop sharing" bar; keep the buttons in step with that.
      s.stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (share.current === s) { share.current = null; setStream(null); } });
    } catch (e) {
      const why = shareProblem(e);
      if (why) onProblem(why);
    }
  };
  const grab = async (): Promise<File | null> => {
    if (!share.current) return null;
    try { return await grabFrame(share.current); } catch (e) { onProblem(shareProblem(e)); return null; }
  };
  return { canShare, sharing: stream !== null, stream, start, grab, stop };
}
