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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FilesPageLink } from "@/components/app-shell/files-and-editor-transition";
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { BackIcon } from "@/components/ui/app-icons";
import { ContentEditorFileTreePicker } from "@/packages/content-editor/opening-files/file-picker";
import { ContentEditorLocaleSelect } from "@/packages/content-editor/opening-files/language-picker";
import { resolveVisibleContentEditorFiles } from "@/packages/content-editor/opening-files/visible-files";
import { ContentEditorActivityLogButton } from "@/components/content-editor/activity-log/content-editor-activity-log-dialog";
import {
  getCatShortcutAriaKeys,
  getCatShortcutLabel,
  type ContentEditorShortcutId,
} from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { ContentEditorPresenceHeaderAvatars } from "@/packages/content-editor/working-together/presence-avatars";
import { ContentEditorSyncStatus } from "@/components/content-editor/sync-status/content-editor-sync-status";
import { ContentEditorQueueToolbarHost } from "@/components/content-editor/queue/content-editor-queue-toolbar-host";
import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Box } from "@/components/ui/layout/box";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMac } from "@/hooks/use-is-mac";

import { contentEditorPageHeaderMessages as messages } from "./content-editor-page-header.messages";
import type { ContentEditorPageActions } from "./content-editor-page-shell";

/** Where the strings were opened from: the project's Files page or a job. */
export type ContentEditorPageBack = { to: "files" | "job"; href: string };

export const ContentEditorPageHeader = observer(function ContentEditorPageHeader({
  back,
  actions,
  headerTrailing,
}: {
  back?: ContentEditorPageBack;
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
        {back ? <BackLink back={back} iconOnly={page.showFileSidebar} /> : null}

        {/* Wide panels have their own rail to close and open the files. This narrower layout, in a
            window wide enough for the files, has none. */}
        {page.showFileSidebar && workspace.viewInputs.isCompact ? (
          <Box hideBelow="large">
            <ContentEditorPanelToggle
              pressed={!ui.filesPanelCollapsed}
              label={intl.formatMessage(
                ui.filesPanelCollapsed
                  ? contentEditorWorkspaceViewMessages.showFilesPanel
                  : contentEditorWorkspaceViewMessages.hideFilesPanel,
              )}
              shortcut="toggleFilesPanel"
              isMac={isMac}
              icon={<SidebarSimpleIcon className="size-4 text-foreground rtl:-scale-x-100" />}
              onToggle={() => ui.toggleFilesPanel()}
            />
          </Box>
        ) : null}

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
            progress={page.localeProgress}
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
        <ContentEditorPresenceHeaderAvatars
          presence={workspace.presence}
          targetLocale={workspace.page.targetLocale}
        />
        {headerTrailing}
        {/* On phones the search field and actions occupy separate rows once the portal mounts. */}
        <ContentEditorQueueToolbarHost className="max-sm:empty:min-h-18" />
      </Box>
    </Box>
  );
});

/**
 * The way out of the editor. Beside a files panel only narrow windows show it, as an icon: wide ones
 * have the job in the breadcrumbs, and the Files page in the panel's menu.
 */
function BackLink({ back, iconOnly }: { back: ContentEditorPageBack; iconOnly: boolean }) {
  const intl = useIntl();
  const label = intl.formatMessage(back.to === "job" ? messages.backToJob : messages.backToFiles);
  const link =
    back.to === "files" ? <FilesPageLink href={back.href} /> : <OrgNavLink href={back.href} />;
  const icon = <BackIcon className="size-4" aria-hidden />;
  if (!iconOnly) {
    return (
      <Button variant="ghost" size="sm" render={link}>
        {icon}
        {label}
      </Button>
    );
  }
  return (
    <Box hideAbove="large">
      <Button variant="ghost" size="icon-sm" aria-label={label} render={link}>
        {icon}
      </Button>
    </Box>
  );
}

/** A header button that shows or hides a side panel, with its shortcut in the tooltip. */
function ContentEditorPanelToggle({
  pressed,
  label,
  shortcut,
  isMac,
  icon,
  onToggle,
}: {
  pressed: boolean;
  label: string;
  shortcut: ContentEditorShortcutId;
  isMac: boolean;
  icon: ReactNode;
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
        <Kbd>{getCatShortcutLabel(isMac, shortcut)}</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}
