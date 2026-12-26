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
import { useState, type ReactNode } from "react";
import { EyeIcon, EyeSlashIcon, StackIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { BrowsedFile, FileProgress } from "@/packages/files/browsing-files/browsed-file";
import type { FileActions } from "@/packages/files/browsing-files/file-actions";
import { ProjectFilesTree } from "@/packages/files/browsing-files/project-files-tree";
import { projectFilesTreeMessages } from "@/packages/files/browsing-files/project-files-tree.messages";
import { projectFilesTreeCollapsedFoldersStorageKey } from "@/packages/files/browsing-files/use-project-files-tree-collapsed-folders";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";
import { cn } from "@/lib/primitives/cn";

import { filePickerMessages } from "./file-picker.messages";
import { contentEditorFilesSidebarMessages } from "./files-sidebar.messages";
import { ContentEditorRepositorySelect } from "./repository-picker";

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
  files: BrowsedFile[];
  /** Remembers collapsed folders per scope (e.g. org and project) across reloads. */
  collapsedFoldersScope?: string;
  fileProgress?: readonly FileProgress[];
  selectedSourcePath: string | null;
  /** Changing it selects `selectedSourcePath` in the list again; see `ProjectFilesTree`. */
  selectionRevision?: number;
  onSelectFile: (sourcePath: string) => void;
  /** Each file's "..." menu. Omit to show none. */
  fileActions?: FileActions;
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
              "flex h-7 w-full shrink-0 items-center gap-2 rounded-md px-2 text-start text-sm outline-none transition-colors pointer-coarse:h-11 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
              allFilesSelected
                ? "bg-primary-muted font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent-muted hover:text-foreground",
            )}
            onClick={handleSelectAllFiles}
          >
            <StackIcon className="size-4 shrink-0" aria-hidden />
            <FormattedMessage {...filePickerMessages.allFiles} />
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
