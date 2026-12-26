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

import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import { ContentEditorRowSizeMenu as RowSizeMenu } from "@/packages/content-editor/choosing-row-size/row-size-menu";

import { useContentEditorRowPreferenceActions } from "./content-editor-row-preferences";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";

/**
 * Row size and One line per segment, in the grid header. The dockable workspace has
 * them in the header's Layout menu instead.
 */
export const ContentEditorRowSizeMenu = observer(function ContentEditorRowSizeMenu() {
  const store = useContentEditorWorkspace();
  const { setDensity, setOneLine, setTextSize } = useContentEditorRowPreferenceActions();

  if (store.layout.hostMounted) {
    return null;
  }

  const isNativeProject = isNativeContentEditorProviderKind(store.fileContext.providerKind);

  return (
    <RowSizeMenu
      rowSize={store.ui.density}
      onRowSizeChange={setDensity}
      textSize={store.ui.textSize}
      onTextSizeChange={setTextSize}
      oneLine={store.ui.oneLine}
      onOneLineChange={setOneLine}
      showSpaces={store.ui.showSpaces}
      onShowSpacesChange={(shown) => store.ui.setShowSpaces(shown)}
      showContextNotes={store.ui.showContextNotes}
      onShowContextNotesChange={(shown) => store.ui.setShowContextNotes(shown)}
      matchColumn={
        isNativeProject
          ? {
              shown: store.ui.showTmMatchColumn,
              onChange: (shown) => store.ui.setShowTmMatchColumn(shown),
            }
          : undefined
      }
      screenshotColumn={
        isNativeProject
          ? {
              shown: store.ui.showScreenshotColumn,
              onChange: (shown) => store.ui.setShowScreenshotColumn(shown),
            }
          : undefined
      }
      nearbyStrings={
        isNativeProject
          ? {
              shown: store.ui.showNearbyStrings,
              onChange: (shown) => store.ui.setShowNearbyStrings(shown),
            }
          : undefined
      }
    />
  );
});
