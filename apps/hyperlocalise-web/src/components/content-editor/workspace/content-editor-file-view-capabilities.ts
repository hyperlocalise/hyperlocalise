/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import {
  inferSupportedDocumentTranslationFileFormat,
  inferSupportedImageTranslationFileFormat,
  inferSupportedOfficeTranslationFileFormat,
  inferSupportedPdfTranslationFileFormat,
  inferSupportedVideoTranslationFileFormat,
} from "@/lib/translation/file-formats";

import type { ContentEditorContentKind } from "@/packages/strings/describing-strings/string-types";

export type ContentEditorFileViewFamily =
  | "image"
  | "video"
  | "text"
  | "office"
  | "document"
  | "office-segments"
  | "pdf-segments";

export type ContentEditorFileViewerId =
  | "image"
  | "video"
  | "docx"
  | "xlsx"
  | "pptx"
  | "markdown"
  | "html"
  | "pdf";

export type ContentEditorFileViewCapabilities = {
  family: ContentEditorFileViewFamily;
  viewerId: ContentEditorFileViewerId | null;
};

/** Families whose files are only edited as a whole file: they have no strings to list. */
const FILE_ONLY_FAMILIES: ReadonlySet<ContentEditorFileViewFamily> = new Set([
  "image",
  "video",
  "office",
]);

/** Whether a file family is edited as strings, so the string lists and grids apply to it. */
export function contentEditorFileFamilyHasStrings(family: ContentEditorFileViewFamily) {
  return !FILE_ONLY_FAMILIES.has(family);
}

function isNativeCatProvider(providerKind?: string | null): boolean {
  return providerKind == null || providerKind === "native";
}

function extensionOf(sourcePath: string): string | null {
  const basename = sourcePath.split(/[\\/]/).pop() ?? sourcePath;
  const dotIndex = basename.lastIndexOf(".");
  if (dotIndex <= 0) {
    return null;
  }
  return basename.slice(dotIndex).toLowerCase();
}

function officeViewerIdForExtension(extension: string | null): ContentEditorFileViewerId | null {
  switch (extension) {
    case ".docx":
      return "docx";
    case ".xlsx":
    case ".xls":
      return "xlsx";
    case ".pptx":
      return "pptx";
    default:
      return null;
  }
}

export function resolveCatFileViewCapabilities(input: {
  sourcePath?: string | null;
  contentKind?: ContentEditorContentKind | null;
  /** Crowdin and other TMS providers already expose markdown as string segments. */
  providerKind?: string | null;
}): ContentEditorFileViewCapabilities {
  const sourcePath = input.sourcePath?.trim() ?? "";
  const contentKind = input.contentKind ?? null;
  const nativeProject = isNativeCatProvider(input.providerKind);

  if (contentKind === "image_file" || inferSupportedImageTranslationFileFormat(sourcePath)) {
    return {
      family: "image",
      viewerId: "image",
    };
  }

  if (contentKind === "video_file" || inferSupportedVideoTranslationFileFormat(sourcePath)) {
    return {
      family: "video",
      viewerId: "video",
    };
  }

  if (inferSupportedPdfTranslationFileFormat(sourcePath)) {
    if (!nativeProject) {
      return {
        family: "text",
        viewerId: null,
      };
    }
    return {
      family: "pdf-segments",
      viewerId: "pdf",
    };
  }

  const extension = extensionOf(sourcePath);
  // Office files ingested as keyed segments. Legacy uploads with no keys keep `office_file`
  // segments and the stored-file viewer below.
  if (contentKind !== "office_file" && inferSupportedOfficeTranslationFileFormat(sourcePath)) {
    if (!nativeProject) {
      return {
        family: "text",
        viewerId: null,
      };
    }

    return {
      family: "office-segments",
      viewerId: officeViewerIdForExtension(extension) ?? "docx",
    };
  }

  const officeFormat =
    contentKind === "office_file" || inferSupportedOfficeTranslationFileFormat(sourcePath);
  if (officeFormat) {
    return {
      family: "office",
      viewerId: officeViewerIdForExtension(extension) ?? "docx",
    };
  }

  if (contentKind === "document" || inferSupportedDocumentTranslationFileFormat(sourcePath)) {
    if (!nativeProject) {
      return {
        family: "text",
        viewerId: null,
      };
    }

    return {
      family: "document",
      viewerId:
        inferSupportedDocumentTranslationFileFormat(sourcePath) === "html" ? "html" : "markdown",
    };
  }

  // String Content Editor files and unknown paths stay in segment views.
  return {
    family: "text",
    viewerId: null,
  };
}

export type ContentEditorDocumentView = {
  externalStringId: string;
  sourceAssetUrl?: string | null;
  targetAssetUrl?: string | null;
  imageVariantId?: string | null;
};

/** File view overlays the source-file ID, which is not a queue key segment. */
export function isCatDocumentFileViewSegmentId(
  segmentId: string,
  documentView?: { externalStringId: string } | null,
) {
  return documentView != null && documentView.externalStringId === segmentId;
}

/** File view for native documents should edit the stored file, not the selected key. */
export function overlayCatDocumentFileViewSegment<
  T extends {
    id: string;
    key: string;
    sourceText: string;
    contentKind?: ContentEditorContentKind;
    sourceAssetUrl?: string | null;
    targetAssetUrl?: string | null;
    imageVariantId?: string | null;
    targetText?: string;
    sourcePath?: string;
  },
>(
  segment: T,
  fileContext: {
    sourcePath: string;
    documentView?: ContentEditorDocumentView | null;
  },
): T {
  const documentView = fileContext.documentView;
  if (!documentView || segment.contentKind === "document") {
    return segment;
  }

  return {
    ...segment,
    id: documentView.externalStringId,
    key: fileContext.sourcePath,
    sourceText: fileContext.sourcePath,
    sourcePath: fileContext.sourcePath,
    contentKind: "document",
    sourceAssetUrl: documentView.sourceAssetUrl ?? null,
    targetAssetUrl: documentView.targetAssetUrl ?? null,
    imageVariantId: documentView.imageVariantId ?? null,
    ...(segment.targetText !== undefined ? { targetText: documentView.targetAssetUrl ?? "" } : {}),
  };
}

export function isCatImageFileSegment(input: {
  sourcePath?: string | null;
  contentKind?: ContentEditorContentKind | null;
}) {
  return resolveCatFileViewCapabilities(input).family === "image";
}

/** All Files queues mix file kinds; the gallery only shows the selected image file. */
export function contentEditorMultilingualGallerySegments<
  T extends {
    id: string;
    sourcePath?: string | null;
    contentKind?: ContentEditorContentKind | null;
  },
>(queueSegments: readonly T[], selectedSegment: T | null | undefined): T[] {
  if (!selectedSegment || !isCatImageFileSegment(selectedSegment)) {
    return [];
  }
  const selectedPath = selectedSegment.sourcePath?.trim();
  if (!selectedPath) {
    return [selectedSegment];
  }
  return queueSegments.filter(
    (segment) => segment.sourcePath === selectedPath && isCatImageFileSegment(segment),
  );
}
