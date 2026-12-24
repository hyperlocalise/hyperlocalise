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
export const NOTION_PIPES_SLUG = "notion";

/** Pages of one automation that are read in a run. */
export const NOTION_MAX_PAGES_PER_RUN = 1000;

/**
 * How long a run starts new pages. The step it runs in can be stopped after five minutes, and Notion's
 * rate limit makes a large workspace take longer. What was done is kept, and the next run goes on.
 */
export const NOTION_RUN_BUDGET_MS = 4 * 60 * 1000;

/** How long a push may write after it said so: until the step it runs in is stopped for certain. */
export const NOTION_PUSH_CLAIM_MS = 6 * 60 * 1000;

/** Notion allows about three requests a second. */
export const NOTION_IMPORT_CONCURRENCY = 2;

export const NOTION_SOURCE_PATH_PREFIX = "notion/";

export function isNotionSourcePath(sourcePath: string): boolean {
  return sourcePath.startsWith(NOTION_SOURCE_PATH_PREFIX) && sourcePath.endsWith(".html");
}
