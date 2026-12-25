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
/** How many rows a list of the Releases page shows at a time. */
export const RELEASES_PAGE_SIZE = 20;

export type Page<T> = {
  items: T[];
  page: number;
  pageCount: number;
  start: number;
  end: number;
  total: number;
};

/** Clamps `page` (1-based) into range so a shrinking list never shows an empty page. */
export function paginate<T>(items: readonly T[], page: number, pageSize = RELEASES_PAGE_SIZE) {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const startIndex = (current - 1) * pageSize;
  const pageItems = items.slice(startIndex, startIndex + pageSize);
  return {
    items: pageItems,
    page: current,
    pageCount,
    start: total === 0 ? 0 : startIndex + 1,
    end: startIndex + pageItems.length,
    total,
  } satisfies Page<T>;
}
