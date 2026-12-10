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

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { ContentEditorWorkspaceGlossaryGuidance } from "../../content-editor-workspace-glossary-guidance";
import { selectDetailsSegment } from "../content-editor-workspace-view-model";

/** The glossary terms found in the string the Details tools follow, docked in the workspace. */
const ContentEditorGlossaryView = observer(function ContentEditorGlossaryView() {
  const store = useContentEditorWorkspace();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segment.id]}>
      <ContentEditorWorkspaceGlossaryGuidance segment={segment} variant="docked" />
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorGlossaryView;
