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

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { ContentEditorStyleGuidePanel } from "@/components/content-editor/style-guide/content-editor-style-guide-panel";

import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { readViewInputs } from "../content-editor-workspace-view-model";

/** The style guide of the project, for plans without guidelines. */
const ContentEditorStyleGuideView = observer(function ContentEditorStyleGuideView() {
  const { organizationSlug, projectId } = readViewInputs(useContentEditorWorkspace());
  const session = useOptionalAppShellSession();
  if (!organizationSlug || !projectId) {
    return null;
  }

  return (
    <ContentEditorStyleGuidePanel
      organizationSlug={organizationSlug}
      projectId={projectId}
      canWriteProjects={session?.canWriteProjects}
    />
  );
});

export default ContentEditorStyleGuideView;
