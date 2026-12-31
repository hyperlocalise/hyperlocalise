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

import { ContentEditorReferenceFilesPanel } from "@/components/content-editor/reference-files/content-editor-reference-files-panel";

import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { readingWidthForPanel } from "../../content-editor-workspace-dom";
import { readViewInputs } from "../content-editor-workspace-view-model";

/** The files that go with the job the editor was opened from. */
const ContentEditorReferenceFilesView = observer(function ContentEditorReferenceFilesView() {
  const store = useContentEditorWorkspace();
  const { organizationSlug, referenceFilesJobId } = readViewInputs(store);
  if (!organizationSlug || !referenceFilesJobId) {
    return null;
  }

  return (
    <ContentEditorReferenceFilesPanel
      organizationSlug={organizationSlug}
      jobId={referenceFilesJobId}
      store={store.referenceFile}
      onStartReading={(panel) => {
        const width = readingWidthForPanel(panel);
        if (width) store.layout.startReading("reference-files", width);
      }}
      onEndReading={() => store.layout.endReading()}
    />
  );
});

export default ContentEditorReferenceFilesView;
