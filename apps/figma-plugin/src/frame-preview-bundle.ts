import {
  PREVIEW_BUNDLE_MAX_BYTES,
  previewBundleFileName,
  renderFramePreview,
  type FramePreview,
  type FramePreviewFile,
  type FrameSnapshot,
} from "./frame-preview";
import { createZip } from "./zip-archive";

export type BuiltPreviewBundle = {
  fileName: string;
  bytes: Uint8Array;
  preview: FramePreview;
};

/**
 * The files of one frame's bundle, in archive order: manifest, page, reference image,
 * then the pictures of layers CSS cannot draw.
 */
export function previewBundleFiles(input: {
  snapshot: FrameSnapshot;
  screenshot: FramePreviewFile;
  images: FramePreviewFile[];
  fileKey: string;
  locale: string;
  capturedAt?: string;
}): { files: FramePreviewFile[]; preview: FramePreview } {
  const preview = renderFramePreview({
    snapshot: input.snapshot,
    fileKey: input.fileKey,
    locale: input.locale,
    screenshotPath: input.screenshot.path,
    capturedAt: input.capturedAt,
  });
  const encoder = new TextEncoder();
  // In reference mode the page draws only the reference image and the linked text.
  const images = preview.fidelity === "reference" ? [] : input.images;
  const files = [
    {
      path: "manifest.json",
      bytes: encoder.encode(`${JSON.stringify(preview.manifest, null, 2)}\n`),
    },
    { path: "index.html", bytes: encoder.encode(preview.html) },
    input.screenshot,
    ...images,
  ];
  return { files, preview };
}

export function buildPreviewBundle(
  input: Parameters<typeof previewBundleFiles>[0],
): BuiltPreviewBundle {
  const { files, preview } = previewBundleFiles(input);
  const bytes = createZip(files);
  if (bytes.byteLength > PREVIEW_BUNDLE_MAX_BYTES) {
    throw new Error(
      `Frame “${input.snapshot.name}” is too large to export as a preview. Split it into smaller frames.`,
    );
  }
  return { fileName: previewBundleFileName(input.snapshot.name), bytes, preview };
}

/** Saves a file from the plugin window. */
export function downloadFile(fileName: string, bytes: Uint8Array, contentType = "application/zip") {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: contentType }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    // The download has started from the click; give the browser a moment to read the blob.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
