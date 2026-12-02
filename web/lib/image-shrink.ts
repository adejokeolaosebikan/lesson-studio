// Browser only. Shrinks a picture before it is sent: screenshots are often huge, and a slide is at most 1920 pixels wide
// in the video, so anything bigger is wasted. Uses the page's canvas, so nothing is uploaded until it is small.

export const MAX_SIDE = 1920;

export type Shrunk = { blob: Blob; width: number; height: number; name: string };

/** The size a picture should be drawn at so its longest side is at most `max`, never enlarged. Pure, so it can be tested. */
export function fitSize(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** Reads a picture file, scales it down, and returns it as WebP (or PNG if the browser can't make WebP). Null if it isn't a picture. */
export async function shrinkImage(file: File): Promise<Shrunk | null> {
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) return null;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { return null; }
  const { width, height } = fitSize(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const webp = await toBlob(canvas, "image/webp", 0.9);
  if (webp && webp.type === "image/webp") return { blob: webp, width, height, name: "screenshot.webp" };
  const png = await toBlob(canvas, "image/png");
  return png ? { blob: png, width, height, name: "screenshot.png" } : null;
}
