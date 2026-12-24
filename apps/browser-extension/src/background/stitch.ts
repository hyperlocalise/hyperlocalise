import { bytesToBase64, dataUrlToBytes } from "../bytes";
import type { Box, Screenshot } from "../capture/types";

export type Tile = Screenshot;

/**
 * Draws the pictures onto one image that shows `part` of the page. The picture keeps the
 * screen's pixels unless a side would be longer than `maxSide`.
 */
export async function stitchTiles(tiles: Tile[], part: Box, maxSide: number): Promise<Screenshot> {
  const images = await Promise.all(
    tiles.map(({ dataUrl }) => createImageBitmap(new Blob([dataUrlToBytes(dataUrl)]))),
  );
  const pixelRatio = images[0]!.width / tiles[0]!.area.width;
  const scale = Math.min(pixelRatio, maxSide / part.width, maxSide / part.height);
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(part.width * scale)),
    Math.max(1, Math.round(part.height * scale)),
  );
  const context = canvas.getContext("2d")!;
  // The first picture goes on top: what a dialog hid in it must not show from a later one.
  for (const [index, { area }] of [...tiles.entries()].reverse()) {
    context.drawImage(
      images[index]!,
      (area.x - part.x) * scale,
      (area.y - part.y) * scale,
      area.width * scale,
      area.height * scale,
    );
  }
  for (const image of images) image.close();
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { dataUrl: `data:image/png;base64,${bytesToBase64(bytes)}`, area: part };
}
