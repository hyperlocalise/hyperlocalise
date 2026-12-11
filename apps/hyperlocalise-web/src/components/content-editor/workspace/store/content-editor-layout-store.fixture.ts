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

import type { ContentEditorLayoutFamily } from "../views/content-editor-workspace-layout-model";
import type { ContentEditorLayoutPresetId } from "../views/content-editor-layout-presets";
import type { ContentEditorLayoutStore } from "./content-editor-layout-store";

/**
 * Puts `layout` on `preset` as the docked host would, for tests that don't render the host:
 * opens `family` when no family is open, then applies the requested model.
 */
export function applyContentEditorLayoutPreset(
  layout: ContentEditorLayoutStore,
  preset: ContentEditorLayoutPresetId,
  family: ContentEditorLayoutFamily = "strings",
) {
  if (!layout.family) {
    layout.openFamily(family);
  }
  layout.applyPreset(preset);
  applyPendingContentEditorLayout(layout);
}

/** Applies a layout change the docked host hasn't picked up yet. */
export function applyPendingContentEditorLayout(layout: ContentEditorLayoutStore) {
  if (layout.pendingModel) {
    layout.handleModelChanged(layout.pendingModel, {
      reason: "setModel",
      isUserInteraction: false,
    });
  }
}

/** Forgets this browser's saved layouts, so a story or test starts from each family's default. */
export function clearSavedContentEditorLayouts() {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("content-editor-layout")) {
      localStorage.removeItem(key);
    }
  }
}
