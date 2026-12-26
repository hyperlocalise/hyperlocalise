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
import { CONTENT_EDITOR_COMPACT_LAYOUT, CONTENT_EDITOR_FILE_LAYOUT } from "./fixed-layouts";
import type { ContentEditorViewId } from "./panels";

/** The tabs of the narrow workspace: the open string, the list of strings, and Details. */
export type ContentEditorCompactPanel = "edit" | "queue" | "ai";

/** What decides which views the narrow workspace, or a workspace with no string open, shows. */
export type ContentEditorCompactVisibleViewsLayout = {
  hasSelectedSegment: boolean;
  /** The narrow workspace shows the file preview in place of its tabs. */
  showsFilePane: boolean;
  compactPanel: ContentEditorCompactPanel;
};

/**
 * The registered views on screen outside the docked layout: the strings list until a
 * string is open, then the file preview or the narrow workspace's selected tab.
 */
export function resolveContentEditorCompactVisibleViews(
  layout: ContentEditorCompactVisibleViewsLayout,
): ReadonlySet<ContentEditorViewId> {
  const comfortable = CONTENT_EDITOR_COMPACT_LAYOUT.panes;
  if (!layout.hasSelectedSegment) {
    return new Set(comfortable.queue);
  }

  if (layout.showsFilePane) {
    return new Set(CONTENT_EDITOR_FILE_LAYOUT.panes.editor);
  }

  switch (layout.compactPanel) {
    case "edit":
      return new Set(comfortable.editor);
    case "queue":
      return new Set(comfortable.queue);
    case "ai":
      return new Set(comfortable.intelligence);
  }
}

export function contentEditorVisibleViewsEqual(
  a: ReadonlySet<ContentEditorViewId>,
  b: ReadonlySet<ContentEditorViewId>,
) {
  if (a.size !== b.size) {
    return false;
  }
  for (const id of a) {
    if (!b.has(id)) {
      return false;
    }
  }
  return true;
}
