/**
 * Client-side image preparation. Browser-only.
 *
 * A modern phone camera produces 4-12MP JPEGs of 3-8MB. Sending that raw costs
 * the student upload time on mobile data and costs us image tokens, for no gain
 * in legibility — a question fills the frame, so 1600px on the long edge is
 * already past the point where the model reads it better. Downscaling here also
 * keeps us comfortably under the route's 5MB ceiling.
 */

export const MAX_EDGE = 1600;
const QUALITY = 0.82;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"];

export interface PreparedImage {
  /** `data:image/jpeg;base64,…`, ready to POST. */
  dataUrl: string;
  /** A small JPEG of the same frame, for the saved-history list. */
  thumbUrl: string;
  width: number;
  height: number;
  bytes: number;
}

/** Long edge of the stored thumbnail. Enough to recognise a question by. */
const THUMB_EDGE = 360;
const THUMB_QUALITY = 0.68;

export class UnsupportedImageError extends Error {
  constructor(type: string) {
    super(
      type
        ? `${type} isn't a supported image format. Use a photo from your camera, or a JPEG or PNG.`
        : "That file doesn't look like an image. Use a photo from your camera, or a JPEG or PNG.",
    );
    this.name = "UnsupportedImageError";
  }
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  // `from-image` applies the EXIF rotation a phone writes instead of rotating
  // pixels. Without it, portrait photos arrive sideways and the model reads a
  // rotated question — which it will cheerfully attempt rather than complain.
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Safari has historically lacked the option; fall through.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "sync";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("The image could not be decoded."));
      img.src = url;
    });
    return img;
  } finally {
    // The bitmap is already rasterised into the element by the time onload runs.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export async function prepareImage(file: File | Blob): Promise<PreparedImage> {
  const type = file instanceof File ? file.type : file.type;
  if (type && !ACCEPTED.includes(type) && !type.startsWith("image/")) {
    throw new UnsupportedImageError(type);
  }

  const source = await decode(file);
  const srcW = "width" in source ? source.width : 0;
  const srcH = "height" in source ? source.height : 0;
  if (!srcW || !srcH) throw new UnsupportedImageError(type);

  const scale = Math.min(1, MAX_EDGE / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser could not prepare the image for upload.");

  // Photographed text survives downscaling much better with smoothing on high.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // JPEG has no alpha; paint white so a transparent PNG screenshot of a
  // question does not come out as black-on-black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);

  if ("close" in source && typeof source.close === "function") source.close();

  const dataUrl = canvas.toDataURL("image/jpeg", QUALITY);
  const bytes = Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

  // Downscaled from the canvas we already have rather than from the source, so
  // this costs one resample instead of a second decode of a multi-megapixel
  // photo — which on a mid-range phone is the slowest part of the whole path.
  return { dataUrl, thumbUrl: thumbnail(canvas, width, height), width, height, bytes };
}

function thumbnail(source: HTMLCanvasElement, width: number, height: number): string {
  const scale = Math.min(1, THUMB_EDGE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  // A missing thumbnail costs a grey placeholder in the list, nothing more.
  if (!ctx) return "";

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", THUMB_QUALITY);
}

/** Pulls the first image out of a paste event, for the desktop path. */
export function imageFromClipboard(items: DataTransferItemList | null): File | null {
  if (!items) return null;
  for (const item of Array.from(items)) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}

/** A crop rectangle in fractions of the image, 0–1 on each axis. */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Rotates and/or crops an already-prepared image, then runs it back through
 * `prepareImage` so the size cap and the thumbnail stay consistent. Cropping
 * a full worksheet down to one question both cuts image tokens and stops the
 * model reading the wrong question.
 */
export async function transformImage(
  image: PreparedImage,
  op: { rotate?: 90 | -90; crop?: CropRect },
): Promise<PreparedImage> {
  const img = new Image();
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error("The image could not be decoded."));
    img.src = image.dataUrl;
  });
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (op.crop) {
    const c = clampRect(op.crop);
    sx = Math.round(c.x * sw);
    sy = Math.round(c.y * sh);
    sw = Math.max(1, Math.round(c.w * img.naturalWidth));
    sh = Math.max(1, Math.round(c.h * img.naturalHeight));
  }
  const turn = op.rotate ?? 0;
  const canvas = document.createElement("canvas");
  canvas.width = turn ? sh : sw;
  canvas.height = turn ? sw : sh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser could not edit the image.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.92));
  if (!blob) throw new Error("This browser could not edit the image.");
  return prepareImage(blob);
}

export function clampRect(r: CropRect): CropRect {
  const x = Math.min(Math.max(r.x, 0), 1);
  const y = Math.min(Math.max(r.y, 0), 1);
  return { x, y, w: Math.min(Math.max(r.w, 0.02), 1 - x), h: Math.min(Math.max(r.h, 0.02), 1 - y) };
}
