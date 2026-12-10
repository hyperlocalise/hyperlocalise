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
import Link from "next/link";
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { SidebarIcon, SidebarSimpleIcon } from "@phosphor-icons/react";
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
import { ContentEditorQueueToolbarHost } from "@/components/content-editor/queue/content-editor-queue-toolbar-host";
import { ContentEditorLayoutMenu } from "@/components/content-editor/workspace/content-editor-layout-menu";
import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypographyP } from "@/components/ui/typography";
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
  const isFileViewOrDesigner =
    ui.adaptiveWorkspaceEnabled && (ui.isFileView || ui.isDesignerPersona);
  const showFilePicker = page.files.length > 0 || page.allFiles;
  // The queue toolbar's "…" menu owns the activity log outside file view.
  const showChromeShortcuts = ui.isFileView;
  // Side-by-side and comfortable views have a Details panel on the right.
  const hasDetailsPanel = ui.viewMode === "side-by-side" || ui.viewMode === "comfortable";
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2 sm:px-4 lg:px-6">
      <div className="flex min-w-0 shrink-0 items-center gap-2">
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
            icon={<SidebarIcon className="size-4 text-foreground" />}
            onToggle={() => ui.toggleFilesPanel()}
          />
        ) : null}

        <nav
          aria-label={intl.formatMessage(messages.backToFilesLabel)}
          className="flex shrink-0 items-center gap-1 text-sm"
        >
          <Link
            href={backHref}
            className="rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={intl.formatMessage(messages.backToFilesLabel)}
          >
            {intl.formatMessage(messages.backToFiles)}
          </Link>
          <span aria-hidden className="text-subtle-foreground">
            /
          </span>
        </nav>

        {showFilePicker ? (
          <div className={isFileViewOrDesigner ? "inline-flex" : "lg:hidden"}>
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
          </div>
        ) : page.selectedSourcePath ? (
          <TypographyP className="max-w-44 font-mono" lineClamp={1} size="xsmall" tone="subtle">
            {page.selectedSourcePath}
          </TypographyP>
        ) : null}

        {page.targetLocales.length > 0 ? (
          <ContentEditorLocaleSelect
            targetLocales={page.targetLocales}
            selectedTargetLocale={page.targetLocale}
            onTargetLocaleChange={actions.onLocaleChange}
          />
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

      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
        {headerTrailing}
        <ContentEditorQueueToolbarHost />
        {/* The dockable workspace's panels are arranged from the Layout menu. */}
        {workspace.layout.hostMounted ? (
          <ContentEditorLayoutMenu className="hidden lg:inline-flex" />
        ) : null}
        {hasDetailsPanel ? (
          <ContentEditorPanelToggle
            className="hidden lg:inline-flex"
            pressed={!ui.detailsPanelCollapsed}
            label={intl.formatMessage(
              ui.detailsPanelCollapsed
                ? contentEditorWorkspaceViewMessages.showDetailsPanel
                : contentEditorWorkspaceViewMessages.hideDetailsPanel,
            )}
            shortcut="toggleDetailsPanel"
            isMac={isMac}
            icon={<SidebarSimpleIcon className="size-4 -scale-x-100 text-foreground" />}
            onToggle={() => ui.toggleDetailsPanel()}
          />
        ) : null}
      </div>
    </div>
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
      <TooltipContent side="bottom" className="flex items-center gap-2">
        <span>{label}</span>
        <kbd className="font-sans text-[11px] opacity-70">
          {getCatShortcutLabel(isMac, shortcut)}
        </kbd>
      </TooltipContent>
    </Tooltip>
  );
}
