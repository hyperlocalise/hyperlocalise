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
import { useState } from "react";

import type { NewSavedView, SavedView } from "./saved-view";
import type { SavedViewsSource } from "./saved-views-store";

/** A view with only what a story or a test cares about. */
export function savedViewFixture(view: Partial<SavedView> & Pick<SavedView, "id">): SavedView {
  return { name: view.id, description: "", icon: null, state: {}, ...view };
}

/** Keeps the views in memory, as a server would, for stories and tests. */
export function useMemorySavedViewsSource(initialViews: SavedView[] = []): SavedViewsSource {
  const [views, setViews] = useState(initialViews);
  return {
    views,
    create: (view: NewSavedView) => {
      setViews((current) => [...current, { ...view, id: `view_${view.name}` }]);
      return Promise.resolve(true);
    },
    update: (viewId, change) => {
      setViews((current) =>
        current.map((view) => (view.id === viewId ? { ...view, ...change } : view)),
      );
      return Promise.resolve(true);
    },
    remove: (viewId) => setViews((current) => current.filter((view) => view.id !== viewId)),
  };
}
