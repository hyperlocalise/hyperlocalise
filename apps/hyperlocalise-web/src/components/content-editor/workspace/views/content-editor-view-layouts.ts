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
  CONTENT_EDITOR_DETAILS_SECTION_ORDER,
  type ContentEditorDetailsSectionId,
} from "@/packages/content-editor/describing-keys/details-sections-store";
import type { ContentEditorViewId } from "./content-editor-view-registry";

/**
 * The fixed panes outside the docked workspace (the narrow workspace's tabs and the page's
 * files pane), described as the registered views each shows. A pane with several Details
 * tools stacks them in one scrolling column.
 */
export type ContentEditorFixedLayout<Pane extends string> = {
  panes: Record<Pane, readonly ContentEditorViewId[]>;
};

/** The Details tools, in the order the Details panel stacks them. */
export const CONTENT_EDITOR_DETAILS_VIEW_IDS: readonly ContentEditorDetailsSectionId[] =
  CONTENT_EDITOR_DETAILS_SECTION_ORDER;

/** The narrow workspace's tabs: strings, the one-string editor, and the Details stack. */
export const CONTENT_EDITOR_COMPACT_LAYOUT = {
  panes: {
    queue: ["strings"],
    editor: ["segment"],
    intelligence: CONTENT_EDITOR_DETAILS_VIEW_IDS,
  },
} as const satisfies ContentEditorFixedLayout<"queue" | "editor" | "intelligence">;

/** The page's left pane: the project's files. */
export const CONTENT_EDITOR_FILES_LAYOUT = {
  panes: { files: ["files"] },
} as const satisfies ContentEditorFixedLayout<"files">;

/** The narrow workspace's file pane: the file preview. */
export const CONTENT_EDITOR_FILE_LAYOUT = {
  panes: { editor: ["file-preview"] },
} as const satisfies ContentEditorFixedLayout<"editor">;

const DETAILS_VIEW_ID_SET = new Set<ContentEditorViewId>(CONTENT_EDITOR_DETAILS_VIEW_IDS);

export function isContentEditorDetailsViewId(
  id: ContentEditorViewId,
): id is ContentEditorDetailsSectionId {
  return DETAILS_VIEW_ID_SET.has(id);
}
