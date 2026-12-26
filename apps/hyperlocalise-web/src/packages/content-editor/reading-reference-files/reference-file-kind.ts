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
import type { ContentEditorOfficeKind } from "@/packages/content-editor/editing-office-files/office-mime";
import { officeMimeTypeForViewer } from "@/packages/content-editor/editing-office-files/office-mime";
import { fileKindOf } from "@/components/ui/file-kind";

/** How the panel shows a file. Null is for files that people can only download. */
export type ReferenceFileViewer =
  | { type: "pdf" | "image" | "video"; mimeType: string }
  | { type: "office"; office: ContentEditorOfficeKind; mimeType: string }
  | { type: "markdown" | "text" };

const MEDIA: Record<string, ReferenceFileViewer> = {
  pdf: { type: "pdf", mimeType: "application/pdf" },
  png: { type: "image", mimeType: "image/png" },
  jpg: { type: "image", mimeType: "image/jpeg" },
  jpeg: { type: "image", mimeType: "image/jpeg" },
  gif: { type: "image", mimeType: "image/gif" },
  webp: { type: "image", mimeType: "image/webp" },
  svg: { type: "image", mimeType: "image/svg+xml" },
  mp4: { type: "video", mimeType: "video/mp4" },
  webm: { type: "video", mimeType: "video/webm" },
};

const MARKDOWN = new Set(["md", "markdown", "mdown", "mkdn", "mdwn", "mkd"]);

function isOfficeKind(extension: string): extension is ContentEditorOfficeKind {
  return extension === "docx" || extension === "xlsx" || extension === "pptx";
}

/**
 * The viewer for a file, from the end of its name. The type its uploader gave it is not used: a web
 * page that says it is a PDF would run in our address.
 */
export function referenceFileViewer(filename: string): ReferenceFileViewer | null {
  const extension = filename.slice(filename.lastIndexOf(".") + 1).toLowerCase();
  if (Object.hasOwn(MEDIA, extension)) return MEDIA[extension];
  if (isOfficeKind(extension)) {
    return { type: "office", office: extension, mimeType: officeMimeTypeForViewer(extension) };
  }
  if (MARKDOWN.has(extension)) return { type: "markdown" };
  if (extension === "txt" || extension === "csv" || extension === "tsv") return { type: "text" };
  const kind = fileKindOf(filename);
  return kind === "text" || kind === "subtitles" ? { type: "text" } : null;
}
