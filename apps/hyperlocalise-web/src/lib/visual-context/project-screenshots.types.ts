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

export const PROJECT_SCREENSHOT_SORTS = [
  "newest",
  "oldest",
  "name",
  "most_strings",
  "fewest_strings",
] as const;
export type ProjectScreenshotSort = (typeof PROJECT_SCREENSHOT_SORTS)[number];

export const PROJECT_SCREENSHOT_FILTERS = ["unbound", "auto_matches"] as const;
export type ProjectScreenshotFilter = (typeof PROJECT_SCREENSHOT_FILTERS)[number];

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
  /** The version branch the screenshot belongs to; null on main. */
  branchName: string | null;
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
  /** Version branch: its own screenshots first, then main's. Defaults to main. */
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

/**
 * Visual context coverage counts. A string is covered when it has a manual binding
 * (accepting an automatic match makes it manual), pending when it has only automatic
 * bindings, and uncovered when it is on no screenshot. Hidden strings are not counted.
 */
export type ProjectVisualContextCoverageCounts = {
  totalStrings: number;
  coveredStrings: number;
  pendingStrings: number;
  uncoveredStrings: number;
};

export type ProjectVisualContextCoverageFile = ProjectVisualContextCoverageCounts & {
  /** Null for strings that belong to no source file. */
  sourcePath: string | null;
};

/** go-svc `GET .../visual-context/coverage`. Files come least covered first. */
export type ProjectVisualContextCoverageResponse = {
  coverage: ProjectVisualContextCoverageCounts & {
    branch: string;
    files: ProjectVisualContextCoverageFile[];
  };
};

export const PROJECT_SCREENSHOT_PAGE_SIZE = 48;
/** go-svc streams at most this many screenshots into one zip. */
export const PROJECT_SCREENSHOT_ZIP_MAX = 100;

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

/** go-svc `GET .../visual-context/screenshots/{screenshotId}`. */
export type ProjectScreenshotDetailResponse = {
  screenshot: {
    id: string;
    name: string | null;
    filename: string;
    imageUrl: string;
    width: number | null;
    height: number | null;
    source: ProjectScreenshotSource;
    figmaUrl: string | null;
    createdAt: string;
    updatedAt: string;
  };
  bindings: ProjectScreenshotBinding[];
  activeMatchProcess: { id: string; status: ProjectScreenshotMatchStatus } | null;
  canManage: boolean;
};

export type ProjectScreenshotReplacementResponse = {
  replacement: { id: string; filename: string };
  upload: {
    url: string;
    method: string;
    headers: Record<string, string[]>;
    expiresAt: string;
  };
};

export type ProjectScreenshotReplacementFinalizeResponse = {
  screenshot: {
    id: string;
    filename: string;
    imageUrl: string;
    width: number | null;
    height: number | null;
  };
  /** The run that moves kept boxes onto the new image; null when matching is off. */
  process: { id: string; status: string } | null;
};
