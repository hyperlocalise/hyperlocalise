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
  type SavedViewFormat,
  savedViewSearchParams,
} from "@/packages/workspace/saving-views/saved-view";

import {
  buildTmEntryListSearchParams,
  parseTmEntryListSearchParams,
  type TmEntryListUrlState,
} from "../store/tm-entry-list-state";

/**
 * A view holds the same fields as the address, without the page and the open entry. Views are for
 * the whole workspace, but an import belongs to one memory, so a view of an import remembers its
 * memory and doesn't show in the others.
 */
export function tmEntryViewFormat(memoryId: string): SavedViewFormat<TmEntryListUrlState> {
  return {
    write: (state) => ({
      ...Object.fromEntries(
        buildTmEntryListSearchParams({ ...state, cursor: undefined, entry: undefined }),
      ),
      ...(state.importBatchId ? { memoryId } : {}),
    }),
    read: (saved) => {
      const state = parseTmEntryListSearchParams(savedViewSearchParams(saved));
      if (state.importBatchId && saved.memoryId !== memoryId) return null;
      return { ...state, cursor: undefined, entry: undefined };
    },
  };
}
