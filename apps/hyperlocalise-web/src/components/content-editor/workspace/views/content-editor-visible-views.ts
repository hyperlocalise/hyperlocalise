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
import type { ContentEditorWorkspaceViewMode } from "../content-editor-workspace-view-mode";
import type { ContentEditorDetailsTab } from "../store/content-editor-workspace-ui-store";
import type { ContentEditorCompactPanel } from "../store/content-editor-workspace-view-inputs-store";
import {
  CONTENT_EDITOR_COMFORTABLE_LAYOUT,
  CONTENT_EDITOR_FILE_LAYOUT,
  CONTENT_EDITOR_MULTILINGUAL_LAYOUT,
  CONTENT_EDITOR_SIDE_BY_SIDE_LAYOUT,
} from "./content-editor-view-layouts";
import type { ContentEditorViewId } from "./content-editor-view-registry";

/** The layout state that decides which panes of today's fixed layouts are on screen. */
export type ContentEditorVisibleViewsLayout = {
  viewMode: ContentEditorWorkspaceViewMode;
  /** True when the workspace shows its narrow, tabbed layout. */
  isCompact: boolean;
  compactPanel: ContentEditorCompactPanel;
  multilingualViewAvailable: boolean;
  hasSelectedSegment: boolean;
  detailsPanelCollapsed: boolean;
  detailsTab: ContentEditorDetailsTab;
  /** False when the string is an image or video, which has no Unicode tab. */
  hasUnicodeTab: boolean;
};

/**
 * Whether the side-by-side Details tab shows the Details stack. A tab the string
 * doesn't offer falls back to Details, so only tabs that are surely shown hide it.
 * Activity is hidden for task-scoped access, which the store can't see, so it counts
 * as Details: fetching too much there is safer than showing an empty stack.
 */
function sideBySideShowsDetailsStack(layout: ContentEditorVisibleViewsLayout) {
  switch (layout.detailsTab) {
    case "qa":
    case "comments":
      return false;
    case "unicode":
      return !layout.hasUnicodeTab;
    case "details":
    case "activity":
      return true;
  }
}

/**
 * The registered views on screen in today's fixed layouts. A view in a collapsed
 * pane or a tab that isn't selected is not visible, even while it stays mounted.
 */
export function resolveContentEditorVisibleViews(
  layout: ContentEditorVisibleViewsLayout,
): ReadonlySet<ContentEditorViewId> {
  if (layout.viewMode === "multilingual" && layout.multilingualViewAvailable) {
    return new Set(CONTENT_EDITOR_MULTILINGUAL_LAYOUT.panes.editor);
  }

  const comfortable = CONTENT_EDITOR_COMFORTABLE_LAYOUT.panes;
  if (!layout.hasSelectedSegment) {
    return new Set(comfortable.queue);
  }

  if (layout.viewMode === "file") {
    return new Set(CONTENT_EDITOR_FILE_LAYOUT.panes.editor);
  }

  if (layout.isCompact) {
    switch (layout.compactPanel) {
      case "edit":
        return new Set(comfortable.editor);
      case "queue":
        return new Set(comfortable.queue);
      case "ai":
        return new Set(comfortable.intelligence);
    }
  }

  if (layout.viewMode === "side-by-side") {
    const sideBySide = CONTENT_EDITOR_SIDE_BY_SIDE_LAYOUT.panes;
    const showsDetails = !layout.detailsPanelCollapsed && sideBySideShowsDetailsStack(layout);
    return new Set([...sideBySide.editor, ...(showsDetails ? sideBySide.intelligence : [])]);
  }

  return new Set([
    ...comfortable.queue,
    ...comfortable.editor,
    ...(layout.detailsPanelCollapsed ? [] : comfortable.intelligence),
  ]);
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
