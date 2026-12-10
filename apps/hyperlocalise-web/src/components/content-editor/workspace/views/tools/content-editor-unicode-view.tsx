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

import { ContentEditorUnicodePanel } from "@/components/content-editor/intelligence/content-editor-unicode-panel";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import {
  selectDetailsPanelProps,
  selectDetailsSegment,
} from "../content-editor-workspace-view-model";

/** Common special characters, inserted at the end of the translation of the followed string. */
const ContentEditorUnicodeView = observer(function ContentEditorUnicodeView() {
  const store = useContentEditorWorkspace();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  const { canEditTranslations, isTranslationLocked, onInsertCharacter } = selectDetailsPanelProps(
    store,
    segment,
  );

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segment.id]}>
      <ScrollArea className="h-full min-h-0">
        <Box paddingX="2u" paddingY="2u" data-inspector-unicode>
          <ContentEditorUnicodePanel
            variant="tab"
            canInsert={Boolean(canEditTranslations && !isTranslationLocked && onInsertCharacter)}
            onInsertCharacter={onInsertCharacter}
          />
        </Box>
      </ScrollArea>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorUnicodeView;
