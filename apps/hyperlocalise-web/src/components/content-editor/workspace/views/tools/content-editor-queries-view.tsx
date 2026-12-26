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
import { observer } from "mobx-react-lite";

import { ContentEditorStringQueriesPanel } from "@/components/content-editor/issues/content-editor-string-queries-panel";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import {
  readViewInputs,
  selectDetailsSegment,
  selectIssueStringLink,
  selectWorkspacePermissions,
} from "../content-editor-workspace-view-model";

/** The queries about the string the Details tools follow. */
const ContentEditorQueriesView = observer(function ContentEditorQueriesView() {
  const store = useContentEditorWorkspace();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  const { organizationSlug, projectId, shell } = readViewInputs(store);
  const { translationKeyId, stringLink } = selectIssueStringLink(store, segment);
  if (!organizationSlug || !projectId) {
    return null;
  }

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segment.id]}>
      <ContentEditorStringQueriesPanel
        organizationSlug={organizationSlug}
        projectId={projectId}
        translationKeyId={translationKeyId}
        targetLocale={shell.fileContext.targetLocale}
        sourceText={segment.sourceText}
        onCreate={
          stringLink && selectWorkspacePermissions(store).canAddComment
            ? () => store.viewInputs.setNewIssueOpen(true)
            : undefined
        }
      />
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorQueriesView;
