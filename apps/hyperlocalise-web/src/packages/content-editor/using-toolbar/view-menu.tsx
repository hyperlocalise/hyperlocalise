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
import { useMemo } from "react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import {
  useViewToolbarExtension,
  ViewToolbarExtensionDisplayMenu,
} from "@/components/ui/view-toolbar-connected";
import type { ViewToolbarExtension, ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import { useIsMac } from "@/hooks/use-is-mac";
import { queueSortMessageByValue } from "@/packages/content-editor/filtering-strings/filter-names";
import type { ContentEditorQueueSort } from "@/packages/content-editor/filtering-strings/queue-filter";
import { getCatShortcutLabel } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";

import {
  contentEditorViewMenuMessages as messages,
  groupingOptionMessages,
} from "./view-menu.messages";

export const CONTENT_EDITOR_QUEUE_DISPLAY_EXTENSION_ID = "content-editor-queue-display";
const PROJECT_DEFAULT_GROUPING = "project-default";

export type ContentEditorGroupingViewMode = "individual" | "grouped";

/** Whether identical strings share a row. A person's `preference` wins over the project's choice. */
export type ContentEditorGroupingChoice = {
  view: ContentEditorGroupingViewMode;
  preference: ContentEditorGroupingViewMode | null;
  changeView: (next: ContentEditorGroupingViewMode | null) => void;
};

/**
 * The editor's display options as a `ViewToolbar` display menu: sort, grouping, and the files
 * panel. The menu registers with `toolbar`, so other features' display options share it.
 */
export const ContentEditorDisplayMenu = observer(function ContentEditorDisplayMenu({
  toolbar,
  queueSort = "file_order",
  onQueueSortChange,
  availableQueueSorts = [],
  grouping,
  filesPanelShown,
  onFilesPanelShownChange,
  hiddenFilesShown,
  onHiddenFilesShownChange,
  triggerProps,
}: {
  toolbar: ViewToolbarStore;
  queueSort?: ContentEditorQueueSort;
  onQueueSortChange?: (sort: ContentEditorQueueSort) => void;
  availableQueueSorts?: readonly ContentEditorQueueSort[];
  /** Left out where identical strings can't share a row. */
  grouping?: ContentEditorGroupingChoice | null;
  filesPanelShown?: boolean;
  /** Left out where the editor has no list of files. */
  onFilesPanelShownChange?: (shown: boolean) => void;
  hiddenFilesShown?: boolean;
  /** Left out when no file is hidden. */
  onHiddenFilesShownChange?: (shown: boolean) => void;
  triggerProps?: Record<`data-${string}`, string>;
}) {
  const intl = useIntl();
  const isMac = useIsMac();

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
                {
                  value: "individual",
                  label: intl.formatMessage(groupingOptionMessages.individual),
                },
                { value: "grouped", label: intl.formatMessage(groupingOptionMessages.grouped) },
                ...(grouping.preference
                  ? [
                      {
                        value: PROJECT_DEFAULT_GROUPING,
                        label: intl.formatMessage(groupingOptionMessages.projectDefault),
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
      displayToggles: () => [
        ...(onHiddenFilesShownChange
          ? [
              {
                id: "show-hidden-files",
                label: intl.formatMessage(messages.showHiddenFiles),
                checked: Boolean(hiddenFilesShown),
                onCheckedChange: onHiddenFilesShownChange,
              },
            ]
          : []),
        ...(onFilesPanelShownChange
          ? [
              {
                id: "files-panel",
                label: `${intl.formatMessage(messages.filesPanel)} (${getCatShortcutLabel(isMac, "toggleFilesPanel")})`,
                checked: Boolean(filesPanelShown),
                onCheckedChange: onFilesPanelShownChange,
              },
            ]
          : []),
      ],
      displayActive: () => queueSort !== "file_order",
    };
  }, [
    availableQueueSorts,
    filesPanelShown,
    grouping,
    hiddenFilesShown,
    intl,
    isMac,
    onFilesPanelShownChange,
    onHiddenFilesShownChange,
    onQueueSortChange,
    queueSort,
  ]);
  useViewToolbarExtension(toolbar, extension);

  return (
    <ViewToolbarExtensionDisplayMenu
      store={toolbar}
      ariaLabel={intl.formatMessage(messages.triggerAria)}
      triggerProps={triggerProps}
    />
  );
});
