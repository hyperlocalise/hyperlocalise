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
import { CONTENT_EDITOR_DETAILS_SECTION_ORDER } from "@/components/content-editor/intelligence/content-editor-details-section-views";

import type { ContentEditorDetailsSectionId } from "../store/content-editor-details-sections-store";
import type { ContentEditorViewId } from "./content-editor-view-registry";

/**
 * Today's fixed layouts, described as the registered views each pane shows. A pane with
 * several Details tools stacks them in one scrolling column, as the Details panel does.
 */
export type ContentEditorFixedLayout<Pane extends string> = {
  panes: Record<Pane, readonly ContentEditorViewId[]>;
};

/** The Details tools, in the order the Details panel stacks them. */
export const CONTENT_EDITOR_DETAILS_VIEW_IDS: readonly ContentEditorDetailsSectionId[] =
  CONTENT_EDITOR_DETAILS_SECTION_ORDER;

/** Comfortable: strings, then the one-string editor, then the Details stack. */
export const CONTENT_EDITOR_COMFORTABLE_LAYOUT = {
  panes: {
    queue: ["strings"],
    editor: ["segment"],
    intelligence: CONTENT_EDITOR_DETAILS_VIEW_IDS,
  },
} as const satisfies ContentEditorFixedLayout<"queue" | "editor" | "intelligence">;

/** Side by side: the grid, with the Details stack in the Details tab beside it. */
export const CONTENT_EDITOR_SIDE_BY_SIDE_LAYOUT = {
  panes: {
    editor: ["grid"],
    intelligence: CONTENT_EDITOR_DETAILS_VIEW_IDS,
  },
} as const satisfies ContentEditorFixedLayout<"editor" | "intelligence">;

/** The page's left pane: the project's files. */
export const CONTENT_EDITOR_FILES_LAYOUT = {
  panes: { files: ["files"] },
} as const satisfies ContentEditorFixedLayout<"files">;

/** The file view: the file preview fills the workspace. */
export const CONTENT_EDITOR_FILE_LAYOUT = {
  panes: { editor: ["file-preview"] },
} as const satisfies ContentEditorFixedLayout<"editor">;

/** All languages: the multilingual grid fills the workspace. */
export const CONTENT_EDITOR_MULTILINGUAL_LAYOUT = {
  panes: { editor: ["multilingual"] },
} as const satisfies ContentEditorFixedLayout<"editor">;

const DETAILS_VIEW_ID_SET = new Set<ContentEditorViewId>(CONTENT_EDITOR_DETAILS_VIEW_IDS);

export function isContentEditorDetailsViewId(
  id: ContentEditorViewId,
): id is ContentEditorDetailsSectionId {
  return DETAILS_VIEW_ID_SET.has(id);
}
