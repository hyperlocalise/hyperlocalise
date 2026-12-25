"use client";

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
import { useContentEditorSourceTextEditing } from "@/packages/content-editor/changing-strings/source-text-editor";

import { useContentEditorWorkspace } from "../content-editor-workspace-context";
import type { ContentEditorViewAvailabilityContext } from "@/packages/content-editor/arranging-panels/panels";
import { selectCanEditSourceText, selectFileFamily } from "./content-editor-workspace-view-model";

/** What decides whether a view has anything for the open file, string and project. */
export function useViewAvailabilityContext(): ContentEditorViewAvailabilityContext {
  const store = useContentEditorWorkspace();
  const sourceTextEditing = useContentEditorSourceTextEditing();
  return {
    fileFamily: selectFileFamily(store),
    canEditSourceText: selectCanEditSourceText(store, Boolean(sourceTextEditing?.canEdit)),
  };
}
