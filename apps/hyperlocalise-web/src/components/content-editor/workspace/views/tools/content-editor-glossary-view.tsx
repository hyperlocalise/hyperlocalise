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
import { ContentEditorWorkspaceTmSearch } from "@/components/content-editor/workspace/content-editor-workspace-tm-search";
import { Box } from "@/components/ui/layout/box";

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
      <Box display="flex" height="full" minHeight="0" flexDirection="column">
        <Box flexSize="fixed" paddingX="2u" paddingTop="1u">
          <ContentEditorPanelLocaleNote segmentId={segment.id} />
          <ContentEditorWorkspaceTmSearch panel="glossary" onInsert={onInsert} />
        </Box>
        <Box minHeight="0" flexSize="grow">
          <ContentEditorWorkspaceGlossaryGuidance segment={segment} variant="docked" />
        </Box>
      </Box>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorGlossaryView;
