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
import { SidebarSimpleIcon } from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import {
  ContentEditorFileTreePicker,
  ContentEditorLocaleSelect,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/content-editor-header-pickers";
import { resolveVisibleContentEditorFiles } from "@/components/content-editor/files/content-editor-visible-files";
import { ContentEditorActivityLogButton } from "@/components/content-editor/activity-log/content-editor-activity-log-dialog";
import {
  getCatShortcutAriaKeys,
  getCatShortcutLabel,
  type ContentEditorShortcutId,
} from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { ContentEditorPresenceHeaderAvatars } from "@/components/content-editor/presence/content-editor-presence-avatars";
import { ContentEditorSyncStatus } from "@/components/content-editor/sync-status/content-editor-sync-status";
import { ContentEditorQueueToolbarHost } from "@/components/content-editor/queue/content-editor-queue-toolbar-host";
import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import { useIsMac } from "@/hooks/use-is-mac";

import { contentEditorPageHeaderMessages as messages } from "./content-editor-page-header.messages";
import type { ContentEditorPageActions } from "./content-editor-page-shell";

export const ContentEditorPageHeader = observer(function ContentEditorPageHeader({
  backHref,
  actions,
  headerTrailing,
}: {
  backHref: string;
  actions: ContentEditorPageActions;
  headerTrailing?: ReactNode;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const workspace = useContentEditorWorkspace();
  const page = workspace.page;
  const ui = workspace.ui;
  const showFilePicker = page.files.length > 0 || page.allFiles;
  // The queue toolbar's "…" menu owns the activity log, except while only the file
  // preview is on screen, which hides the queue toolbar.
  const showChromeShortcuts = workspace.showsFileViewOnly;
  return (
    <Box
      display="flex"
      flexSize="fixed"
      flexWrap="wrap"
      alignY="center"
      spacing="1u"
      border="bottom"
      paddingX={{ base: "1.5u", small: "2u", large: "3u" }}
      paddingY="1u"
    >
      <div className="flex min-h-8 min-w-0 basis-full items-center gap-2 lg:basis-auto">
        {page.showFileSidebar ? (
          <ContentEditorPanelToggle
            className="hidden lg:inline-flex"
            pressed={!ui.filesPanelCollapsed}
            label={intl.formatMessage(
              ui.filesPanelCollapsed
                ? contentEditorWorkspaceViewMessages.showFilesPanel
                : contentEditorWorkspaceViewMessages.hideFilesPanel,
            )}
            shortcut="toggleFilesPanel"
            isMac={isMac}
            icon={<SidebarSimpleIcon className="size-4 text-foreground" />}
            onToggle={() => ui.toggleFilesPanel()}
          />
        ) : null}

        <Box
          tagName="nav"
          aria-label={intl.formatMessage(messages.backToFilesLabel)}
          display="flex"
          flexSize="fixed"
          alignY="center"
          spacing="0.5u"
          textSize="small"
        >
          <Link
            href={backHref}
            className="rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            {intl.formatMessage(messages.backToFiles)}
          </Link>
          <Text tagName="span" aria-hidden tone="subtlest" size="inherit">
            /
          </Text>
        </Box>

        {showFilePicker ? (
          <Box minWidth="0" hideAbove="large">
            <ContentEditorFileTreePicker
              files={resolveVisibleContentEditorFiles(
                page.files,
                ui.hiddenFilesHidden,
                page.allFiles ? null : page.selectedSourcePath,
              )}
              fileProgress={page.fileProgress}
              selectedSourcePath={page.selectedSourcePath ?? ""}
              onSelectFile={actions.onSelectFile}
              allFilesSelected={page.allFiles}
              onSelectAllFiles={page.canUseAllFiles ? actions.onSelectAllFiles : undefined}
              repositoryFullNames={page.repositoryFullNames}
              selectedRepositoryFullName={page.selectedRepositoryFullName}
              onRepositoryChange={actions.onRepositoryChange}
            />
          </Box>
        ) : page.selectedSourcePath ? (
          <TypographyP
            maxWidth="11rem"
            font="mono"
            hideBelow={page.showFileSidebar ? "large" : undefined}
            lineClamp={1}
            size="xsmall"
            tone="subtle"
          >
            {page.selectedSourcePath}
          </TypographyP>
        ) : null}

        {page.targetLocales.length > 0 ? (
          <ContentEditorLocaleSelect
            targetLocales={page.targetLocales}
            selectedTargetLocale={page.targetLocale}
            onTargetLocaleChange={actions.onLocaleChange}
          />
        ) : page.showFileSidebar && !showFilePicker ? (
          <Skeleton shape="control" height={8} width={32} hideBelow="large" />
        ) : null}

        {showChromeShortcuts &&
        page.showActivityLog &&
        page.organizationSlug &&
        page.projectId &&
        page.activitySourcePath ? (
          <ContentEditorActivityLogButton
            organizationSlug={page.organizationSlug}
            projectId={page.projectId}
            sourcePath={page.activitySourcePath}
          />
        ) : null}
      </div>

      <Box
        display="flex"
        minHeight="control"
        minWidth="0"
        flexSize="grow"
        flexWrap="wrap"
        alignX="end"
        alignY="center"
        spacing="1u"
      >
        <ContentEditorSyncStatus />
        <ContentEditorPresenceHeaderAvatars />
        {headerTrailing}
        {/* On phones the search field and actions occupy separate rows once the portal mounts. */}
        <ContentEditorQueueToolbarHost className="max-sm:empty:min-h-18" />
      </Box>
    </Box>
  );
});

/** A header button that shows or hides a side panel, with its shortcut in the tooltip. */
function ContentEditorPanelToggle({
  pressed,
  label,
  shortcut,
  isMac,
  icon,
  className,
  onToggle,
}: {
  pressed: boolean;
  label: string;
  shortcut: ContentEditorShortcutId;
  isMac: boolean;
  icon: ReactNode;
  className?: string;
  onToggle: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn("size-8 shrink-0", className)}
            aria-pressed={pressed}
            aria-label={label}
            aria-keyshortcuts={getCatShortcutAriaKeys(isMac, shortcut)}
            onClick={onToggle}
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <Text tagName="span" size="inherit">
          {label}
        </Text>
        <kbd className="font-sans text-2xs opacity-70">{getCatShortcutLabel(isMac, shortcut)}</kbd>
      </TooltipContent>
    </Tooltip>
  );
}
