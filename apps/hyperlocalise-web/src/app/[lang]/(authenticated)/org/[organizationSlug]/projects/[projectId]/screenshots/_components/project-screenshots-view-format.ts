"use client";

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
  PROJECT_SCREENSHOT_FILTERS,
  PROJECT_SCREENSHOT_SORTS,
  PROJECT_SCREENSHOT_SOURCES,
} from "@/lib/visual-context/project-screenshots.types";
import type { SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";

import {
  DEFAULT_PROJECT_SCREENSHOTS_QUERY,
  type ProjectScreenshotsQueryState,
} from "./project-screenshots-page-content-view";

/** The saved value when the list still knows it, or the list's default. */
function known<T extends string>(values: readonly T[], saved: unknown, fallback: T): T {
  return values.find((value) => value === saved) ?? fallback;
}

/**
 * Views are for every project of the workspace, but a file belongs to one, so a view of a file
 * remembers its project and doesn't show in the others.
 */
export function projectScreenshotsViewFormat(
  projectId: string,
): SavedViewFormat<ProjectScreenshotsQueryState> {
  const defaults = DEFAULT_PROJECT_SCREENSHOTS_QUERY;
  return {
    write: ({ search, sort, filter, source, sourcePath }) => ({
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(sort !== defaults.sort ? { sort } : {}),
      ...(filter !== defaults.filter ? { filter } : {}),
      ...(source !== defaults.source ? { source } : {}),
      ...(sourcePath ? { sourcePath, projectId } : {}),
    }),
    read: (saved) => {
      const sourcePath = typeof saved.sourcePath === "string" ? saved.sourcePath : null;
      if (sourcePath && saved.projectId !== projectId) return null;
      return {
        search: typeof saved.search === "string" ? saved.search : "",
        sort: known(PROJECT_SCREENSHOT_SORTS, saved.sort, defaults.sort),
        filter: known(["all", ...PROJECT_SCREENSHOT_FILTERS], saved.filter, defaults.filter),
        source: known(["all", ...PROJECT_SCREENSHOT_SOURCES], saved.source, defaults.source),
        sourcePath,
      };
    },
  };
}
