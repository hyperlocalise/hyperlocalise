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
import type { SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";

import {
  DEFAULT_INBOX_LIST_FILTERS as defaults,
  INBOX_PRIORITY_FILTERS,
  INBOX_READ_FILTERS,
  INBOX_TYPE_FILTERS,
  type InboxListFilters,
} from "./inbox-list-filters";

/** The saved value when the list still knows it, or the list's default. */
function known<T extends string>(values: readonly T[], saved: unknown, fallback: T): T {
  return values.find((value) => value === saved) ?? fallback;
}

/** "Needs you" and "Other" are not saved: they follow the open row. */
export const inboxViewFormat: SavedViewFormat<InboxListFilters> = {
  write: ({ priority, read, type }) => ({
    ...(priority !== defaults.priority ? { priority } : {}),
    ...(read !== defaults.read ? { read } : {}),
    ...(type !== defaults.type ? { type } : {}),
  }),
  read: (saved) => ({
    priority: known(INBOX_PRIORITY_FILTERS, saved.priority, defaults.priority),
    read: known(INBOX_READ_FILTERS, saved.read, defaults.read),
    type: known(INBOX_TYPE_FILTERS, saved.type, defaults.type),
  }),
};
