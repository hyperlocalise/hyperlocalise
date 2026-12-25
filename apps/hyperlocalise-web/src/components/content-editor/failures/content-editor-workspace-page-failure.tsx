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
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { ContentEditorPageFailure } from "@/packages/content-editor/showing-failures/failure-notices";
import { ContentEditorPageResult } from "@/packages/content-editor/showing-results/result-notices";

/** What failed or worked for the whole file, with a way to the string that a failure is about. */
export function ContentEditorWorkspacePageFailure() {
  const workspace = useOptionalCatWorkspace();
  return (
    <>
      <ContentEditorPageFailure
        hasString={(segmentId) => workspace?.queue.segmentMeta.has(segmentId) ?? false}
        onShowString={(segmentId) => workspace?.setSelectedSegmentId(segmentId)}
      />
      <ContentEditorPageResult />
    </>
  );
}
