"use client";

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
import { useCallback, useState } from "react";

import { useContentEditorGrouping } from "@/components/content-editor/groups/content-editor-grouping-context";
import {
  CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR,
  ContentEditorLayoutDisplayExtension,
} from "@/components/content-editor/workspace/content-editor-layout-menu";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import type { ContentEditorQueueSort } from "@/packages/content-editor/filtering-strings/queue-filter";
import { hasHiddenContentEditorFiles } from "@/packages/content-editor/opening-files/visible-files";
import { ContentEditorDisplayMenu } from "@/packages/content-editor/using-toolbar/view-menu";
import { onboardingAnchorProps } from "@/packages/workspace/onboarding/onboarding-flow";

/** The View menu of the open file, plus the docked workspace's layout when it is mounted. */
export const ContentEditorViewMenu = observer(function ContentEditorViewMenu(sort: {
  queueSort?: ContentEditorQueueSort;
  onQueueSortChange?: (sort: ContentEditorQueueSort) => void;
  availableQueueSorts?: readonly ContentEditorQueueSort[];
}) {
  const store = useOptionalCatWorkspace();
  const grouping = useContentEditorGrouping();
  // useState, not useMemo: the React Compiler treats a value memoised once as constant and caches
  // what render reads from it, so this MobX store's changes would never show.
  const [localToolbar] = useState(() => new ViewToolbarStore());
  const toolbar = store?.viewToolbar ?? localToolbar;
  // The docked workspace arranges its panels from here too: one display menu, no Layout menu.
  const docked = Boolean(store?.layout.hostMounted);
  const showFiles = useCallback(
    (shown: boolean) => store?.ui.setFilesPanelCollapsed(!shown),
    [store],
  );
  const showHiddenFiles = useCallback(
    (shown: boolean) => store?.ui.setHiddenFilesHidden(!shown),
    [store],
  );
  const hasFiles = Boolean(store?.page.showFileSidebar);
  const hasHiddenFiles = hasFiles && hasHiddenContentEditorFiles(store?.page.files ?? []);

  return (
    <>
      {store && docked ? <ContentEditorLayoutDisplayExtension toolbar={toolbar} /> : null}
      <ContentEditorDisplayMenu
        {...sort}
        toolbar={toolbar}
        grouping={grouping}
        filesPanelShown={!store?.ui.filesPanelCollapsed}
        onFilesPanelShownChange={hasFiles ? showFiles : undefined}
        hiddenFilesShown={!store?.ui.hiddenFilesHidden}
        onHiddenFilesShownChange={hasHiddenFiles ? showHiddenFiles : undefined}
        // The layout tour points at the menu that arranges the panels.
        triggerProps={
          docked
            ? (onboardingAnchorProps(CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR) as Record<
                `data-${string}`,
                string
              >)
            : undefined
        }
      />
    </>
  );
});
