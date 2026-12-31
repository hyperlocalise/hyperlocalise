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
import { progressOfBytes, type FileProgress } from "@/components/ui/file-progress";
/** Where a screenshot came from. */
export type ProjectScreenshotSource = "upload" | "figma" | "api" | "capture";

export const PROJECT_SCREENSHOT_SOURCES = [
  "upload",
  "figma",
  "api",
  "capture",
] as const satisfies readonly ProjectScreenshotSource[];

export const PROJECT_SCREENSHOT_SORTS = [
  "newest",
  "oldest",
  "name",
  "most_strings",
  "fewest_strings",
] as const;

export type ProjectScreenshotSort = (typeof PROJECT_SCREENSHOT_SORTS)[number];

export const PROJECT_SCREENSHOT_FILTERS = ["unbound", "auto_matches", "needs_fix"] as const;

export type ProjectScreenshotFilter = (typeof PROJECT_SCREENSHOT_FILTERS)[number];

export type ProjectScreenshotMatchStatus = "queued" | "in_progress";

/** A screenshot on the project's Screenshots page. */
export type ProjectScreenshot = {
  id: string;
  name: string | null;
  filename: string;
  imageUrl: string;
  width: number | null;
  height: number | null;
  source: ProjectScreenshotSource;
  figmaUrl: string | null;
  /** The version branch the screenshot belongs to; null on main. */
  branchName: string | null;
  manualBindingsCount: number;
  autoBindingsCount: number;
  activeMatchProcess: { id: string; status: ProjectScreenshotMatchStatus } | null;
  createdBy: { id: string; name: string | null } | null;
  createdAt: string;
  updatedAt: string;
};

/** A box on a screenshot, in percentages of the image so it holds at any zoom or size. */
export type ProjectScreenshotMarker = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** One string bound to a screenshot, as edit mode shows it. */
export type ProjectScreenshotBinding = {
  id: string;
  externalStringId: string;
  key: string;
  sourceText: string;
  sourcePath: string | null;
  marker: ProjectScreenshotMarker | null;
  /** `auto` came from matching and waits for someone to accept or reject it. */
  source: "manual" | "auto";
  /** The image was replaced and matching did not find this string on the new one. */
  missingFromImage: boolean;
};

export type ProjectScreenshotUploadFailure = "too_large" | "invalid_type" | "failed";

export type ProjectScreenshotUploadRow = {
  id: string;
  name: string;
  /** In bytes. */
  size: number;
  status: "queued" | "uploading" | "done" | "failed";
  /** How many bytes of an `uploading` file have left the browser. */
  sent?: number;
  failure?: ProjectScreenshotUploadFailure;
  /** The server's message for a `failed` upload, when it gave one. */
  message?: string;
};

/** The upload around a screenshot's icon. */
export function screenshotUploadProgress(row: ProjectScreenshotUploadRow): FileProgress {
  switch (row.status) {
    case "queued":
      return { state: "waiting" };
    case "uploading":
      return progressOfBytes(row.sent ?? 0, row.size);
    case "done":
      return { state: "done" };
    case "failed":
      return { state: "failed" };
  }
}

/** One screenshot and the strings on it, as edit mode shows them. */
export type ScreenshotDetail = {
  screenshot: Omit<
    ProjectScreenshot,
    "branchName" | "manualBindingsCount" | "autoBindingsCount" | "activeMatchProcess" | "createdBy"
  >;
  bindings: ProjectScreenshotBinding[];
  activeMatchProcess: ProjectScreenshot["activeMatchProcess"];
  canManage: boolean;
};
