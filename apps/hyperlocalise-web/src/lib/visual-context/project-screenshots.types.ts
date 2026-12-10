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

/** Where a screenshot came from. Mirrors `project_visual_context_screenshots.source`. */
export type ProjectScreenshotSource = "upload" | "figma" | "api" | "capture";

export const PROJECT_SCREENSHOT_SOURCES = [
  "upload",
  "figma",
  "api",
  "capture",
] as const satisfies readonly ProjectScreenshotSource[];

export type ProjectScreenshotSort =
  | "newest"
  | "oldest"
  | "name"
  | "most_strings"
  | "fewest_strings";

export type ProjectScreenshotFilter = "unbound" | "auto_matches";

export type ProjectScreenshotMatchStatus = "queued" | "in_progress";

/** One card on the project Screenshots page (go-svc `GET .../visual-context/screenshots`). */
export type ProjectScreenshot = {
  id: string;
  name: string | null;
  filename: string;
  imageUrl: string;
  width: number | null;
  height: number | null;
  source: ProjectScreenshotSource;
  figmaUrl: string | null;
  manualBindingsCount: number;
  autoBindingsCount: number;
  activeMatchProcess: { id: string; status: ProjectScreenshotMatchStatus } | null;
  createdBy: { id: string; name: string | null } | null;
  createdAt: string;
  updatedAt: string;
};

export type ProjectScreenshotListQuery = {
  q?: string;
  sort?: ProjectScreenshotSort;
  filter?: ProjectScreenshotFilter;
  source?: ProjectScreenshotSource;
  /** Screenshots with a string from this source file. */
  sourcePath?: string;
  branch?: string;
  limit?: number;
  offset?: number;
};

export type ProjectScreenshotListResponse = {
  screenshots: ProjectScreenshot[];
  total: number;
  /** Whether the caller may upload, rename, match and delete (the editor's upload permission). */
  canManage: boolean;
};

export const PROJECT_SCREENSHOT_PAGE_SIZE = 48;
/** go-svc streams at most this many screenshots into one zip. */
export const PROJECT_SCREENSHOT_ZIP_MAX = 100;
