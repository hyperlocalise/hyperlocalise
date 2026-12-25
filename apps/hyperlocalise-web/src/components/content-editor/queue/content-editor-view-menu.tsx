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
import { useMemo, useState } from "react";
import { useIntl } from "react-intl";

import { getCatShortcutLabel } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { hasHiddenContentEditorFiles } from "@/components/content-editor/files/content-editor-visible-files";
import { useContentEditorGrouping } from "@/components/content-editor/groups/content-editor-grouping-context";
import { groupMessages } from "@/components/content-editor/groups/content-editor-groups.messages";
import { contentEditorViewMenuMessages as messages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import {
  CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR,
  ContentEditorLayoutDisplayExtension,
} from "@/components/content-editor/workspace/content-editor-layout-menu";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { onboardingAnchorProps } from "@/packages/workspace/onboarding/onboarding-flow";
import {
  useViewToolbarExtension,
  ViewToolbarExtensionDisplayMenu,
} from "@/components/ui/view-toolbar-connected";
import { ViewToolbarStore, type ViewToolbarExtension } from "@/components/ui/view-toolbar-store";
import { useIsMac } from "@/hooks/use-is-mac";

import type { ContentEditorQueueSort } from "@/packages/content-editor/filtering-strings/queue-filter";
import { queueSortMessageByValue } from "@/packages/content-editor/filtering-strings/filter-names";

export const CONTENT_EDITOR_QUEUE_DISPLAY_EXTENSION_ID = "content-editor-queue-display";
const PROJECT_DEFAULT_GROUPING = "project-default";

/**
 * The editor's display options as a `ViewToolbar` display menu: sort, grouping, and the files
 * panel, plus the docked workspace's layout when it is mounted. The menu registers with the
 * workspace's toolbar store, so other features' display options share it.
 */
export const ContentEditorViewMenu = observer(function ContentEditorViewMenu({
  queueSort = "file_order",
  onQueueSortChange,
  availableQueueSorts = [],
}: {
  queueSort?: ContentEditorQueueSort;
  onQueueSortChange?: (sort: ContentEditorQueueSort) => void;
  availableQueueSorts?: readonly ContentEditorQueueSort[];
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const store = useOptionalCatWorkspace();
  const grouping = useContentEditorGrouping();
  // useState, not useMemo: the React Compiler treats a value memoised once as constant and caches
  // what render reads from it, so this MobX store's changes would never show.
  const [localToolbar] = useState(() => new ViewToolbarStore());
  const toolbar = store?.viewToolbar ?? localToolbar;
  // The docked workspace arranges its panels from here too: one display menu, no Layout menu.
  const docked = Boolean(store?.layout.hostMounted);

  const extension = useMemo<ViewToolbarExtension>(() => {
    const showSort = Boolean(onQueueSortChange) && availableQueueSorts.length > 1;
    return {
      id: CONTENT_EDITOR_QUEUE_DISPLAY_EXTENSION_ID,
      order: 10,
      ordering: () =>
        showSort && onQueueSortChange
          ? {
              options: availableQueueSorts.map((sort) => ({
                value: sort,
                label: intl.formatMessage(queueSortMessageByValue[sort]),
              })),
              value: queueSort,
              onChange: (value) => onQueueSortChange(value as ContentEditorQueueSort),
            }
          : null,
      grouping: () =>
        grouping
          ? {
              options: [
                { value: "individual", label: intl.formatMessage(groupMessages.individual) },
                { value: "grouped", label: intl.formatMessage(groupMessages.grouped) },
                ...(grouping.preference
                  ? [
                      {
                        value: PROJECT_DEFAULT_GROUPING,
                        label: intl.formatMessage(groupMessages.projectDefault),
                      },
                    ]
                  : []),
              ],
              value: grouping.view,
              onChange: (value) => {
                if (value === PROJECT_DEFAULT_GROUPING) {
                  grouping.changeView(null);
                } else if (value === "individual" || value === "grouped") {
                  grouping.changeView(value);
                }
              },
            }
          : null,
      displayToggles: () => {
        if (!store?.page.showFileSidebar) {
          return [];
        }
        return [
          ...(hasHiddenContentEditorFiles(store.page.files)
            ? [
                {
                  id: "show-hidden-files",
                  label: intl.formatMessage(messages.showHiddenFiles),
                  checked: !store.ui.hiddenFilesHidden,
                  onCheckedChange: (checked: boolean) => store.ui.setHiddenFilesHidden(!checked),
                },
              ]
            : []),
          {
            id: "files-panel",
            label: `${intl.formatMessage(messages.filesPanel)} (${getCatShortcutLabel(isMac, "toggleFilesPanel")})`,
            checked: !store.ui.filesPanelCollapsed,
            onCheckedChange: (checked: boolean) => store.ui.setFilesPanelCollapsed(!checked),
          },
        ];
      },
      displayActive: () => queueSort !== "file_order",
    };
  }, [availableQueueSorts, grouping, intl, isMac, onQueueSortChange, queueSort, store]);
  useViewToolbarExtension(toolbar, extension);

  return (
    <>
      {store && docked ? <ContentEditorLayoutDisplayExtension toolbar={toolbar} /> : null}
      <ViewToolbarExtensionDisplayMenu
        store={toolbar}
        ariaLabel={intl.formatMessage(messages.triggerAria)}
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
