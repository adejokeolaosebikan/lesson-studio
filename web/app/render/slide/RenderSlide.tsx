"use client";

import { useEffect, useState } from "react";
import Slide from "@/components/slide/Slide";
import type { SlideContent } from "@/lib/designs";
import { normalizeTheme } from "@/lib/theme";

export type RenderRequest = { beat?: number; content: SlideContent; reveal?: number; showNote?: boolean; page?: number; theme?: unknown };

declare global {
  interface Window {
    /** Called by the video worker: draws one slide state and resolves once it is on screen. */
    __renderSlide?: (req: RenderRequest) => Promise<true>;
    __renderReady?: boolean;
  }
}

/**
 * A blank 1920 x 1080 canvas that the video worker fills, one slide state at a time, and photographs.
 * Animations are switched off here: a screenshot must show the finished state, not a card halfway through fading in.
 */
export default function RenderSlide() {
  const [req, setReq] = useState<RenderRequest | null>(null);

  useEffect(() => {
    window.__renderSlide = (r) =>
      new Promise<true>((resolve) => {
        setReq(r);
        // Two animation frames: the first lets React draw, the second lets the browser paint.
        requestAnimationFrame(() => requestAnimationFrame(async () => {
          await document.fonts.ready;
          if (r.beat === undefined && r.content.design === "cards" && !r.content.overrides) {
            for (const el of document.querySelectorAll<HTMLElement>('#slide-root p[data-path$=".body"]')) {
              // Reset on each shot, including when React reused the previous node.
              el.style.fontSize = "calc(13.5 * var(--u))";
              el.style.overflowWrap = "anywhere";
              for (let size = 13; size >= 11 && el.scrollHeight > el.clientHeight + 4; size -= .5) {
                el.style.fontSize = `calc(${size} * var(--u))`;
              }
            }
          }
          resolve(true);
        }));
      });
    window.__renderReady = true;
    return () => { delete window.__renderSlide; delete window.__renderReady; };
  }, []);

  return (
    <>
      {/* Also hides Next.js's development-mode corner button and error banner, which would otherwise appear in every frame. */}
      <style>{`*, *::before, *::after { transition: none !important; animation: none !important; } body { background: #fff !important; } nextjs-portal, [data-nextjs-toast], [data-nextjs-dev-tools-button] { display: none !important; }`}</style>
      <div id="slide-root" style={{ width: 1920, height: 1080, position: "fixed", left: 0, top: 0, zIndex: 100, background: "#fff" }}>
        {/* The theme comes from the video maker as plain data, so it is checked here before it is drawn. */}
        {req && <Slide beat={req.beat} content={req.content} reveal={req.reveal} showNote={req.showNote} page={req.page} theme={req.theme ? normalizeTheme(req.theme) : undefined} />}
      </div>
    </>
  );
}
