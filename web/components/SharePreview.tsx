"use client";

import { useEffect, useRef } from "react";

/** A small live picture of the tab being shared, so the person can see for certain which page "Take screenshot" will capture. */
export default function SharePreview({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {}); // a muted preview may be paused by the browser; the live frame still shows once it plays
    return () => { el.srcObject = null; };
  }, [stream]);
  return (
    <video
      ref={video} muted playsInline autoPlay aria-label="Live preview of the tab you are sharing"
      className="aspect-video w-56 rounded-lg border border-line bg-black object-contain"
    />
  );
}
