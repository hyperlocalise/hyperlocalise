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
import { CaretDownIcon, ColumnsIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { Fragment, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  getCatShortcutAriaKeys,
  getCatShortcutLabel,
} from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { hasHiddenContentEditorFiles } from "@/components/content-editor/files/content-editor-visible-files";
import { useContentEditorGrouping } from "@/components/content-editor/groups/content-editor-grouping-context";
import { groupMessages } from "@/components/content-editor/groups/content-editor-groups.messages";
import { contentEditorViewMenuMessages as messages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import {
  CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR,
  ContentEditorLayoutHelpSubmenu,
  ContentEditorLayoutSubmenu,
  ContentEditorRowSizeGroup,
} from "@/components/content-editor/workspace/content-editor-layout-menu";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { onboardingAnchorProps } from "@/components/onboarding/onboarding-flow";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

import type { ContentEditorQueueSort } from "./content-editor-queue-filter";
import { queueSortMessageByValue } from "./content-editor-queue-filter-messages";

type ViewMenuSection = { id: string; className?: string; content: ReactNode };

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
  const sections: ViewMenuSection[] = [];
  // The docked workspace arranges its panels from here too: one View menu, no Layout menu.
  const docked = Boolean(store?.layout.hostMounted);

  if (docked) {
    // Arranging panels needs room, so these are for wide screens.
    sections.push({
      id: "workspace-layout",
      className: "hidden lg:block",
      content: (
        <DropdownMenuGroup>
          <ContentEditorLayoutSubmenu />
        </DropdownMenuGroup>
      ),
    });
    sections.push({ id: "row-size", content: <ContentEditorRowSizeGroup /> });
  }

  if (onQueueSortChange && availableQueueSorts.includes("untranslated_first")) {
    sections.push({
      id: "sort",
      content: (
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.sortLabel} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={queueSort}
            onValueChange={(value) => onQueueSortChange(value as ContentEditorQueueSort)}
          >
            {availableQueueSorts.map((sortValue) => (
              <DropdownMenuRadioItem key={sortValue} value={sortValue}>
                <FormattedMessage {...queueSortMessageByValue[sortValue]} />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      ),
    });
  }

  if (grouping) {
    sections.push({
      id: "grouping",
      content: (
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.groupingLabel} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={grouping.view}
            onValueChange={(value) => {
              if (value === "individual" || value === "grouped") {
                grouping.changeView(value);
              }
            }}
          >
            <DropdownMenuRadioItem value="individual">
              <FormattedMessage {...groupMessages.individual} />
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="grouped">
              <FormattedMessage {...groupMessages.grouped} />
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          {grouping.preference ? (
            <DropdownMenuItem onClick={() => grouping.changeView(null)}>
              <FormattedMessage {...groupMessages.projectDefault} />
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
      ),
    });
  }

  if (store?.page.showFileSidebar && hasHiddenContentEditorFiles(store.page.files)) {
    sections.push({
      id: "files",
      content: (
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.filesLabel} />
          </DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={!store.ui.hiddenFilesHidden}
            onCheckedChange={(checked) => store.ui.setHiddenFilesHidden(!checked)}
          >
            <FormattedMessage {...messages.showHiddenFiles} />
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
      ),
    });
  }

  if (store?.page.showFileSidebar) {
    sections.push({
      id: "panels",
      // Panel collapse only applies to the desktop split layout.
      className: "hidden lg:block",
      content: (
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.panelsLabel} />
          </DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={!store.ui.filesPanelCollapsed}
            onCheckedChange={(checked) => store.ui.setFilesPanelCollapsed(!checked)}
            aria-keyshortcuts={getCatShortcutAriaKeys(isMac, "toggleFilesPanel")}
          >
            <FormattedMessage {...messages.filesPanel} />
            <DropdownMenuShortcut aria-hidden>
              {getCatShortcutLabel(isMac, "toggleFilesPanel")}
            </DropdownMenuShortcut>
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
      ),
    });
  }

  if (docked) {
    sections.push({
      id: "help",
      className: "hidden lg:block",
      content: (
        <DropdownMenuGroup>
          <ContentEditorLayoutHelpSubmenu />
        </DropdownMenuGroup>
      ),
    });
  }

  if (sections.length === 0) {
    return null;
  }

  const hasNonDefaultSort = queueSort !== "file_order";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn("h-8 gap-1.5 font-normal", hasNonDefaultSort && "border-success-border")}
            aria-label={intl.formatMessage(messages.triggerAria)}
            // The layout tour points at the menu that arranges the panels.
            {...(docked ? onboardingAnchorProps(CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR) : {})}
          />
        }
      >
        <ColumnsIcon className="size-3.5" aria-hidden />
        <span className="text-xs">
          <FormattedMessage {...messages.trigger} />
        </span>
        <CaretDownIcon className="size-3 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-(--available-height) w-60 overflow-y-auto">
        {sections.map((section, index) => (
          <Fragment key={section.id}>
            {index > 0 ? <DropdownMenuSeparator className={section.className} /> : null}
            <div className={section.className}>{section.content}</div>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
