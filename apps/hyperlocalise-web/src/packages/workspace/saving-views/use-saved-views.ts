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
import { useLayoutEffect, useState } from "react";

import { SavedViewsStore, type SavedViewsInput } from "./saved-views-store";

/**
 * Saved views for one list. The list says how its state is saved (`format`) and shows a view's
 * state when one is opened (`onOpen`). Hand the store to `ViewToolbarSavedViews` and
 * `SavedViewEditor`, or register `savedViewsExtension` in a `ViewToolbarStore`.
 */
export function useSavedViews<TState>(input: SavedViewsInput<TState>): SavedViewsStore<TState> {
  const [store] = useState(() => new SavedViewsStore(input));
  useLayoutEffect(() => store.sync(input));
  return store;
}
