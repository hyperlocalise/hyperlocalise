import { dataUrlToBytes } from "../bytes";
import type { Box, Screenshot } from "../capture/types";

const COVER_COLOR = "#d4d4d8";
/** Letters can reach a little out of their line's box. */
const COVER_MARGIN = 2;
/** The largest PNG that is sent as is. A larger picture becomes a JPEG. */
const MAX_PNG_BYTES = 4 * 1024 * 1024;
const JPEG_QUALITY = 0.9;

export type CoveredImage = { blob: Blob; extension: "png" | "jpg"; width: number; height: number };

/** Paints over the covered parts. The pixels below them are gone from the result. */
export async function coverScreenshot(
  screenshot: Screenshot,
  covers: readonly Box[],
): Promise<CoveredImage> {
  const image = await createImageBitmap(new Blob([dataUrlToBytes(screenshot.dataUrl)]));
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0);
  const scale = image.width / screenshot.area.width;
  image.close();
  context.fillStyle = COVER_COLOR;
  for (const box of covers) {
    context.fillRect(
      Math.floor((box.x - screenshot.area.x - COVER_MARGIN) * scale),
      Math.floor((box.y - screenshot.area.y - COVER_MARGIN) * scale),
      Math.ceil((box.width + 2 * COVER_MARGIN) * scale),
      Math.ceil((box.height + 2 * COVER_MARGIN) * scale),
    );
  }
  const size = { width: canvas.width, height: canvas.height };
  const png = await canvas.convertToBlob({ type: "image/png" });
  if (png.size <= MAX_PNG_BYTES) return { blob: png, extension: "png", ...size };
  const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: JPEG_QUALITY });
  return { blob: jpeg, extension: "jpg", ...size };
}

/** Where a box sits on the image, in percent, or null when it is not on it. */
export function boxInPercent(boxes: readonly Box[], area: Box) {
  if (boxes.length === 0) return null;
  const left = Math.max(area.x, Math.min(...boxes.map(({ x }) => x)));
  const top = Math.max(area.y, Math.min(...boxes.map(({ y }) => y)));
  const right = Math.min(area.x + area.width, Math.max(...boxes.map(({ x, width }) => x + width)));
  const bottom = Math.min(
    area.y + area.height,
    Math.max(...boxes.map(({ y, height }) => y + height)),
  );
  if (right - left < 1 || bottom - top < 1) return null;
  const percent = (value: number, whole: number) => Math.round((value / whole) * 10_000) / 100;
  return {
    left: percent(left - area.x, area.width),
    top: percent(top - area.y, area.height),
    width: percent(right - left, area.width),
    height: percent(bottom - top, area.height),
  };
}
