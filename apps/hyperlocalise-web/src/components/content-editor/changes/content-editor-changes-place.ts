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
import type { ContentEditorWorkspaceOrchestrator } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";

/** Compact rows keep their height, so their changes show in the Activity panel, not in the row. */
export function showsChangesInPanel(workspace: ContentEditorWorkspaceOrchestrator) {
  return workspace.showsGrid && workspace.ui.density === "compact";
}
