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
import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import { EyeIcon, EyeSlashIcon, StackIcon } from "@phosphor-icons/react";
import { useDefaultLayout, type LayoutStorage } from "react-resizable-panels";
import { FormattedMessage, useIntl } from "react-intl";

import type {
  ProjectFileProgressRecord,
  ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import type { ProjectFileTreeActionsConfig } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu";
import { ContentEditorRepositorySelect } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/content-editor-header-pickers";
import { contentEditorHeaderPickersMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/content-editor-header-pickers.messages";
import { ProjectFilesTree } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-tree";
import { projectFilesTreeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-tree.messages";
import { projectFilesTreeCollapsedFoldersStorageKey } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/use-project-files-tree-collapsed-folders";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  CAT_PANEL_COLLAPSED_SIZE,
  useContentEditorCollapsiblePanel,
} from "@/components/content-editor/workspace/use-content-editor-collapsible-panel";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import { cn } from "@/lib/primitives/cn";

import { contentEditorFilesSidebarMessages } from "./content-editor-files-sidebar.messages";

export function ContentEditorFilesSidebar({
  files,
  selectedSourcePath,
  selectionRevision,
  onSelectFile,
  fileActions,
  allFilesSelected = false,
  onSelectAllFiles,
  repositoryFullNames,
  selectedRepositoryFullName = null,
  onRepositoryChange,
  hiddenFilesHidden = false,
  onHiddenFilesHiddenChange,
  fileProgress,
  footer,
  className,
  collapsedFoldersScope,
}: {
  files: ProjectFileRecord[];
  /** Remembers collapsed folders per scope (e.g. org and project) across reloads. */
  collapsedFoldersScope?: string;
  fileProgress?: readonly ProjectFileProgressRecord[];
  selectedSourcePath: string | null;
  /** Changing it selects `selectedSourcePath` in the list again; see `ProjectFilesTree`. */
  selectionRevision?: number;
  onSelectFile: (sourcePath: string) => void;
  /** Each file's "..." menu. Omit to show none. */
  fileActions?: ProjectFileTreeActionsConfig;
  allFilesSelected?: boolean;
  onSelectAllFiles?: () => void;
  repositoryFullNames?: readonly string[];
  selectedRepositoryFullName?: string | null;
  onRepositoryChange?: (repositoryFullName: string, destinationSourcePath: string) => void;
  hiddenFilesHidden?: boolean;
  /** Offers the hidden-files toggle. Omit when no file is hidden. */
  onHiddenFilesHiddenChange?: (hidden: boolean) => void;
  footer?: ReactNode;
  className?: string;
}) {
  const intl = useIntl();
  const [searchQuery, setSearchQuery] = useState("");
  // A single repository is auto-selected, so the switcher only earns space with a real choice.
  const showRepositorySelect = Boolean(repositoryFullNames && repositoryFullNames.length > 1);

  const commitRepositorySelection = (destinationSourcePath: string) => {
    if (!onRepositoryChange || !selectedRepositoryFullName) {
      return;
    }

    onRepositoryChange(selectedRepositoryFullName, destinationSourcePath);
  };

  const handleSelectFile = (sourcePath: string) => {
    commitRepositorySelection(sourcePath);
    onSelectFile(sourcePath);
  };

  const handleSelectAllFiles = () => {
    commitRepositorySelection(CONTENT_EDITOR_ALL_FILES_SOURCE_PATH);
    onSelectAllFiles?.();
  };

  const handleRepositoryChange = (repositoryFullName: string) => {
    if (!onRepositoryChange) {
      return;
    }

    const destinationSourcePath = allFilesSelected
      ? CONTENT_EDITOR_ALL_FILES_SOURCE_PATH
      : (selectedSourcePath ?? "");
    if (!destinationSourcePath) {
      return;
    }

    onRepositoryChange(repositoryFullName, destinationSourcePath);
  };

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 w-full flex-col border-e border-border bg-background",
        className,
      )}
    >
      <VisuallyHidden tagName="h2">
        <FormattedMessage {...contentEditorFilesSidebarMessages.filesTitle} />
      </VisuallyHidden>
      <Box
        border="bottom"
        paddingX="1.5u"
        paddingY="1u"
        display="flex"
        flexDirection="column"
        spacing="1u"
      >
        {showRepositorySelect && repositoryFullNames ? (
          <ContentEditorRepositorySelect
            repositoryFullNames={repositoryFullNames}
            selectedRepositoryFullName={selectedRepositoryFullName}
            onRepositoryChange={handleRepositoryChange}
          />
        ) : null}

        <Row spacing="0.5u" alignY="center">
          <SearchField
            size="sm"
            value={searchQuery}
            onValueChange={setSearchQuery}
            label={intl.formatMessage(projectFilesTreeMessages.searchFiles)}
            placeholder={intl.formatMessage(projectFilesTreeMessages.searchFiles)}
          />
          {onHiddenFilesHiddenChange ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-sm"

                    aria-pressed={hiddenFilesHidden}
                    aria-label={intl.formatMessage(
                      hiddenFilesHidden
                        ? contentEditorFilesSidebarMessages.showHiddenFiles
                        : contentEditorFilesSidebarMessages.hideHiddenFiles,
                    )}
                    onClick={() => onHiddenFilesHiddenChange(!hiddenFilesHidden)}
                  />
                }
              >
                {hiddenFilesHidden ? (
                  <EyeSlashIcon className="size-4" aria-hidden />
                ) : (
                  <EyeIcon className="size-4" aria-hidden />
                )}
              </TooltipTrigger>
              <TooltipContent>
                {intl.formatMessage(
                  hiddenFilesHidden
                    ? contentEditorFilesSidebarMessages.showHiddenFiles
                    : contentEditorFilesSidebarMessages.hideHiddenFiles,
                )}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </Row>
      </Box>

      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        paddingX="1u"
        paddingY="1u"
      >
        {onSelectAllFiles ? (
          <button
            type="button"
            aria-pressed={allFilesSelected}
            className={cn(
              "flex h-7 w-full shrink-0 items-center gap-2 rounded-md px-2 text-start text-sm outline-none transition-colors focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
              allFilesSelected
                ? "bg-primary-muted font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent-muted hover:text-foreground",
            )}
            onClick={handleSelectAllFiles}
          >
            <StackIcon className="size-4 shrink-0" aria-hidden />
            <FormattedMessage {...contentEditorHeaderPickersMessages.allFiles} />
          </button>
        ) : null}
        <Box minHeight="0" flexSize="grow">
          {files.length === 0 ? (
            <Box paddingX="1u" paddingY="2u">
              <Text tagName="p" size="small" tone="subtle" alignment="center">
                <FormattedMessage {...contentEditorFilesSidebarMessages.noFiles} />
              </Text>
            </Box>
          ) : null}
          <ProjectFilesTree
            files={files}
            selectedSourcePath={allFilesSelected ? "" : (selectedSourcePath ?? "")}
            selectionRevision={selectionRevision}
            onSelectFile={handleSelectFile}
            onActivateFile={handleSelectFile}
            fileActions={fileActions}
            ariaLabel={intl.formatMessage(contentEditorFilesSidebarMessages.sourceFilesAriaLabel)}
            fillHeight
            // The editor's narrow sidebar keeps the room for file names.
            hideUploadedStatus
            fileProgress={fileProgress}
            searchQuery={searchQuery}
            collapsedFoldersStorageKey={
              collapsedFoldersScope
                ? projectFilesTreeCollapsedFoldersStorageKey(
                    `content-editor:${collapsedFoldersScope}`,
                  )
                : undefined
            }
          />
        </Box>
      </Box>

      {footer ? <Box border="top">{footer}</Box> : null}
    </aside>
  );
}

export const CAT_FILES_LAYOUT_ID = "content-editor-page-files";

const FILES_PANEL_IDS = ["files", "workspace"] as const;
const FILES_DEFAULT_SIZE = "17.5rem";
const FILES_MIN_SIZE = "14rem";
const FILES_MAX_SIZE = "30rem";
const WORKSPACE_MIN_SIZE = "28rem";
/** Complement of the compact workspace breakpoint in `content-editor-workspace.tsx`. */
const FILES_SIDEBAR_QUERY = "(min-width: 1024px)";

function subscribeFilesSidebarAvailable(onStoreChange: () => void) {
  const mediaQuery = window.matchMedia(FILES_SIDEBAR_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getFilesSidebarAvailable() {
  return window.matchMedia(FILES_SIDEBAR_QUERY).matches;
}

/** Desktop-first so hydration does not start the pane collapsed. */
function getFilesSidebarAvailableServerSnapshot() {
  return true;
}

/**
 * The file tree is only offered from the `lg` breakpoint up; narrower viewports
 * reach files through the header picker instead.
 */
function useFilesSidebarAvailable() {
  return useSyncExternalStore(
    subscribeFilesSidebarAvailable,
    getFilesSidebarAvailable,
    getFilesSidebarAvailableServerSnapshot,
  );
}

const BROWSER_LAYOUT_STORAGE: LayoutStorage = {
  getItem: readBrowserLocalStorageItem,
  setItem: writeBrowserLocalStorageItem,
};

const EMPTY_LAYOUT_STORAGE: LayoutStorage = {
  getItem: () => null,
  setItem: () => undefined,
};

function subscribeLayoutStorage() {
  return () => undefined;
}

/**
 * Where the files panel's width is kept. The server has no `localStorage`, and hydration has to
 * match what the server rendered, so both start with nothing saved. The files panel only mounts
 * after hydration, so it still opens at its saved width.
 */
function useFilesLayoutStorage() {
  return useSyncExternalStore(
    subscribeLayoutStorage,
    () => BROWSER_LAYOUT_STORAGE,
    () => EMPTY_LAYOUT_STORAGE,
  );
}

export function ContentEditorPageBody({
  sidebar,
  sidebarCollapsed = false,
  onSidebarCollapsedChange,
  children,
}: {
  sidebar?: ReactNode;
  sidebarCollapsed?: boolean;
  onSidebarCollapsedChange?: (collapsed: boolean) => void;
  children: ReactNode;
}) {
  const intl = useIntl();
  const isSidebarAvailable = useFilesSidebarAvailable();
  const layoutStorage = useFilesLayoutStorage();
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: CAT_FILES_LAYOUT_ID,
    panelIds: [...FILES_PANEL_IDS],
    onlySaveAfterUserInteractions: true,
    storage: layoutStorage,
  });
  const hasSidebar = Boolean(sidebar);
  // Narrow viewports pin the pane shut without overwriting the saved preference.
  const isCollapsed = !isSidebarAvailable || sidebarCollapsed;
  const filesPanel = useContentEditorCollapsiblePanel({
    collapsed: hasSidebar ? isCollapsed : undefined,
    onCollapsedChange: isSidebarAvailable ? onSidebarCollapsedChange : undefined,
  });

  return (
    <ResizablePanelGroup
      id={CAT_FILES_LAYOUT_ID}
      orientation="horizontal"
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
    >
      {/* Keyed so rendering the sidebar never remounts the workspace subtree. */}
      {hasSidebar ? (
        <Fragment key="files">
          <ResizablePanel
            id="files"
            defaultSize={FILES_DEFAULT_SIZE}
            minSize={FILES_MIN_SIZE}
            maxSize={FILES_MAX_SIZE}
            collapsible
            collapsedSize={CAT_PANEL_COLLAPSED_SIZE}
            panelRef={filesPanel.panelRef}
            onResize={filesPanel.onResize}
          >
            <Box
              display="flex"
              height="full"
              minHeight="0"
              minWidth="0"
              flexDirection="column"
              overflow="hidden"
              inert={isCollapsed}
            >
              {sidebar}
            </Box>
          </ResizablePanel>
          <ResizableHandle
            withHandle
            hideBelow="large"
            aria-label={intl.formatMessage(contentEditorWorkspaceViewMessages.resizeFilesPanel)}
          />
        </Fragment>
      ) : null}
      <ResizablePanel
        key="workspace"
        id="workspace"
        minSize={isSidebarAvailable && hasSidebar ? WORKSPACE_MIN_SIZE : undefined}
      >
        <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden px-3 py-2 sm:px-4 lg:px-6 lg:ps-2">
          {children}
        </div>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
