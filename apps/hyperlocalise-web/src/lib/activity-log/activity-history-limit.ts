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

/** What a page of activity says about the plan. An older server says nothing. */
export type ActivityHistoryLimit = {
  /** How many days back the plan shows. Null when it shows everything. */
  historyDays?: number | null;
  /** There are older entries that the plan doesn't show. */
  olderHidden?: boolean;
};

/**
 * The days that the plan shows, once a list has ended because of them. Null while there is more to
 * load, and when nothing is hidden.
 */
export function activityHiddenAfterDays(
  pages: readonly ActivityHistoryLimit[] | undefined,
): number | null {
  const last = pages?.at(-1);
  return last?.olderHidden ? (last.historyDays ?? null) : null;
}
