"use client";

import { useState } from "react";

// Download directly from private storage. App Hosting never buffers a lesson-sized file.
export default function DownloadPackage({ lessonId, videoId }: { lessonId: string; videoId: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/handout/${lessonId}?video=${videoId}`);
      if (!response.ok) throw Error();
      const { name, text, url, manifest } = await response.json();
      const media = await fetch(url);
      if (!media.ok) throw Error();
      const bytes = await media.arrayBuffer();
      if (!bytes.byteLength) throw Error();
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      const sha256 = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      zip.file("lesson.mp4", bytes);
      zip.file("guide.txt", text);
      zip.file("manifest.json", JSON.stringify({ ...manifest, sha256 }, null, 2));
      const link = document.createElement("a");
      link.download = name + ".zip";
      link.href = URL.createObjectURL(await zip.generateAsync({ type: "blob" }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button className="media-button" type="button" disabled={busy} onClick={download}>
      {busy ? "Preparing ZIP…" : "Download lesson package"}
    </button>
    {failed && <span role="alert" className="media-error basis-full">Couldn’t make the ZIP. Refresh to check approval or download the files separately.</span>}
  </>;
}
