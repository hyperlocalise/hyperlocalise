import { base64ToBytes } from "../bytes";
import type { SnapshotResource } from "../capture/types";

/** File types a bundle takes, by their first bytes. */
const SIGNATURES: { extension: string; matches: (bytes: Uint8Array) => boolean }[] = [
  { extension: "png", matches: (bytes) => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]) },
  { extension: "jpg", matches: (bytes) => startsWith(bytes, [0xff, 0xd8, 0xff]) },
  { extension: "gif", matches: (bytes) => ascii(bytes, 0, 4) === "GIF8" },
  {
    extension: "webp",
    matches: (bytes) => ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP",
  },
  { extension: "avif", matches: (bytes) => /^ftypavi[fs]$/.test(ascii(bytes, 4, 12)) },
  { extension: "woff", matches: (bytes) => ascii(bytes, 0, 4) === "wOFF" },
  { extension: "woff2", matches: (bytes) => ascii(bytes, 0, 4) === "wOF2" },
  { extension: "otf", matches: (bytes) => ascii(bytes, 0, 4) === "OTTO" },
  {
    extension: "ttf",
    matches: (bytes) =>
      startsWith(bytes, [0x00, 0x01, 0x00, 0x00]) || ascii(bytes, 0, 4) === "true",
  },
];
const FONT_EXTENSIONS = new Set(["woff", "woff2", "otf", "ttf"]);
/** Drawn at twice the size, so it stays sharp on dense screens. */
const DRAWING_SCALE = 2;
const MAX_DRAWING_SIDE = 2_000;

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...bytes.subarray(start, end));
}

export function extensionOf(bytes: Uint8Array): string | null {
  return SIGNATURES.find(({ matches }) => matches(bytes))?.extension ?? null;
}

export type BundleFile = {
  token: string;
  path: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** Pixels of the file for each pixel of the original, so a drawing keeps its size. */
  density: number;
};

/**
 * Names a resource for the bundle. SVG and icon files are not allowed in one, so they are drawn
 * as PNG. Null when the file is neither a picture nor a font after all.
 */
export async function bundleFileOf(resource: SnapshotResource): Promise<BundleFile | null> {
  if (resource.base64 === null) return null;
  const bytes = base64ToBytes(resource.base64);
  const name = `assets/${resource.token.replace("hl-asset-", "")}`;
  const extension = extensionOf(bytes);
  if (extension) {
    if (FONT_EXTENSIONS.has(extension) !== (resource.kind === "font")) return null;
    return { token: resource.token, path: `${name}.${extension}`, bytes, density: 1 };
  }
  if (resource.kind === "font") return null;
  const drawn = await drawAsPng(bytes);
  return drawn && { token: resource.token, path: `${name}.png`, ...drawn };
}

async function drawAsPng(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Pick<BundleFile, "bytes" | "density"> | null> {
  const isSvg = new TextDecoder().decode(bytes.subarray(0, 2_048)).includes("<svg");
  const url = URL.createObjectURL(new Blob([bytes], isSvg ? { type: "image/svg+xml" } : {}));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width === 0 || height === 0) return null;
    const scale = Math.min(DRAWING_SCALE, MAX_DRAWING_SIDE / Math.max(width, height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    );
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    return { bytes: new Uint8Array(await blob.arrayBuffer()), density: canvas.width / width };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
