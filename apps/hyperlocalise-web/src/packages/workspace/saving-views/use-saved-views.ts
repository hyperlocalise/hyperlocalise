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
import { autorun } from "mobx";
import { useLayoutEffect, useState } from "react";

import { lendTableLayout, useUsualTableLayout } from "@/components/ui/use-table-layout";

import { SavedViewsStore, type SavedViewsInput } from "./saved-views-store";

/**
 * Saved views for one list. The list says how its state is saved (`format`) and shows a view's
 * state when one is opened (`onOpen`). Hand the store to `ViewToolbarSavedViews` and
 * `SavedViewEditor`, or register `savedViewsExtension` in a `ViewToolbarStore`.
 *
 * With `tableId`, the id that the list gives to `useTableLayout`, views keep its columns too. An open
 * view then shows its own columns, and the person's usual ones are back when it closes.
 */
export function useSavedViews<TState>({
  tableId,
  ...listInput
}: Omit<SavedViewsInput<TState>, "usualColumns"> & {
  tableId?: string;
}): SavedViewsStore<TState> {
  const usualColumns = useUsualTableLayout(tableId ?? "");
  const input = { ...listInput, usualColumns: tableId ? usualColumns : undefined };
  const [store] = useState(() => new SavedViewsStore(input));
  useLayoutEffect(() => store.sync(input));
  useLayoutEffect(() => {
    if (!tableId) return;
    const stop = autorun(() => {
      const layout = store.columns;
      lendTableLayout(
        tableId,
        layout && { layout, onLayoutChange: (next) => store.setColumns(next) },
      );
    });
    return () => {
      stop();
      lendTableLayout(tableId, null);
    };
  }, [store, tableId]);
  return store;
}
