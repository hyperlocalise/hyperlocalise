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
import type {
  ProjectScreenshotSource,
  ProjectScreenshotSort,
  ProjectScreenshotFilter,
  ScreenshotDetail,
  ProjectScreenshot,
} from "@/packages/screenshots/describing-screenshots/screenshot";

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

/** go-svc `GET .../visual-context/screenshots/{screenshotId}`. */
export type ProjectScreenshotDetailResponse = ScreenshotDetail;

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
