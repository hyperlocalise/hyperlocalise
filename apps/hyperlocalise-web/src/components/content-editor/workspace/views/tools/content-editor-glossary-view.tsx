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
import { ContentEditorTmSearchBody } from "@/components/content-editor/intelligence/content-editor-tm-search";

import {
  selectDetailsPanelProps,
  selectDetailsSegment,
} from "../content-editor-workspace-view-model";
import { ContentEditorPanelLocaleNote } from "./content-editor-panel-locale-note";

/** The glossary terms found in the string the Details tools follow, docked in the workspace. */
const ContentEditorGlossaryView = observer(function ContentEditorGlossaryView() {
  const store = useContentEditorWorkspace();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  const props = selectDetailsPanelProps(store, segment);
  const onInsert =
    props.canEditTranslations !== false && !props.isTranslationLocked
      ? props.onInsertCharacter
      : undefined;

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segment.id]}>
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 px-4 pt-2">
          <ContentEditorPanelLocaleNote segmentId={segment.id} />
          <ContentEditorTmSearchBody panel="glossary" onInsert={onInsert} />
        </div>
        <div className="min-h-0 flex-1">
          <ContentEditorWorkspaceGlossaryGuidance segment={segment} variant="docked" />
        </div>
      </div>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorGlossaryView;
