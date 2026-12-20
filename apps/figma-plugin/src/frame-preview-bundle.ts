import {
  PREVIEW_BUNDLE_MAX_BYTES,
  PREVIEW_MAX_FILES,
  PREVIEW_MAX_NODES,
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
  const name = input.snapshot.name;
  // Refuse here what the upload would refuse, so people see why before they upload.
  if (files.length > PREVIEW_MAX_FILES) {
    throw new Error(
      `Frame “${name}” needs ${files.length} files, more than the ${PREVIEW_MAX_FILES} a preview can hold. Flatten or merge vector layers, or split the frame.`,
    );
  }
  if (preview.manifest.nodes.length > PREVIEW_MAX_NODES) {
    throw new Error(
      `Frame “${name}” has ${preview.manifest.nodes.length} linked layers, more than the ${PREVIEW_MAX_NODES} a preview can map. Split it into smaller frames.`,
    );
  }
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
