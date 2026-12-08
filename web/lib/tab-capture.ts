// Browser only. Lets the person share one browser tab with Lesson Studio, then take a still picture of it whenever they like.
// The video of the tab stays on this page: nothing is recorded or sent anywhere. Only the single frame they ask for is turned
// into a picture, and it then goes through the same path as a pasted screenshot (shrunk, then saved to their private storage).

export type TabShare = { stream: MediaStream; video: HTMLVideoElement };

export const canShareTab = (): boolean =>
  typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";

/** A plain-words reason for a failed share or capture. Pure, so it is tested. Empty when the person simply closed the picker. */
export function shareProblem(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError") return "";
  // Pressing Cancel and a browser that won't show the picker look the same from here, so say what to try instead of staying silent.
  if (name === "NotAllowedError") return "No tab was shared. If no picker appeared, this browser blocks tab sharing: open Lesson Studio in Chrome, or take a screenshot and press Ctrl+V.";
  if (name === "NotFoundError") return "There was nothing to share. Open the page you want in another tab, then try again.";
  if (name === "NotSupportedError" || name === "TypeError") return "This browser can't share a tab. Take a screenshot yourself and press Ctrl+V.";
  if (error instanceof Error && error.message === "no-frame") return "The shared tab hasn't shown anything yet. Look at that tab for a second, then try again.";
  return "Couldn't capture the tab. Take a screenshot yourself and press Ctrl+V.";
}

/**
 * Asks the browser which tab to share (the browser shows its own picker). Throws if the person cancels.
 * `selfBrowserSurface: "exclude"` keeps this page's own tab out of the list: sharing it is never what anyone wants here, and
 * it is the easiest mistake to make because the browser tends to highlight it first.
 */
export async function startShare(): Promise<TabShare> {
  const options = { video: true, audio: false, selfBrowserSurface: "exclude" } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw e;
  }
  return { stream, video };
}

/** Is the shared tab still being shared (the person can end it from the browser's own bar)? */
export const isSharing = (share: TabShare | null): boolean => Boolean(share && share.stream.getVideoTracks().some((t) => t.readyState === "live"));

/** One still picture of what the shared tab shows right now. */
export async function grabFrame(share: TabShare): Promise<File> {
  const { video } = share;
  if (!video.videoWidth || !video.videoHeight) throw new Error("no-frame");
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no-canvas");
  ctx.drawImage(video, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("no-frame");
  return new File([blob], "tab.png", { type: "image/png" });
}

export function stopShare(share: TabShare | null): void {
  if (!share) return;
  share.stream.getTracks().forEach((t) => t.stop());
  share.video.srcObject = null;
}
