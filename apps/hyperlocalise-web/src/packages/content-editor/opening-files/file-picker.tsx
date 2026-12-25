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
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { useEffect, useMemo, useState } from "react";
import { FilesIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { SearchField } from "@/components/ui/search-field";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";

import { projectFilesTreeMessages } from "@/packages/files/browsing-files/project-files-tree.messages";
import { ProjectFilesTree } from "@/packages/files/browsing-files/project-files-tree";
import type { BrowsedFile, FileProgress } from "@/packages/files/browsing-files/browsed-file";

import { filePickerMessages } from "./file-picker.messages";
import { RepositoryMenu } from "./repository-picker";

export function contentEditorSourcePathDisplayName(sourcePath: string): string {
  const normalized = sourcePath.replaceAll("\\", "/").replace(/\/+$/, "");
  const segments = normalized.split("/").filter(Boolean);
  return segments.at(-1) ?? sourcePath;
}

export function ContentEditorFileTreePicker({
  files,
  selectedSourcePath,
  onSelectFile,
  allFilesSelected = false,
  onSelectAllFiles,
  repositoryFullNames,
  selectedRepositoryFullName = null,
  onRepositoryChange,
  fileProgress,
}: {
  files: BrowsedFile[];
  fileProgress?: readonly FileProgress[];
  selectedSourcePath: string;
  onSelectFile: (sourcePath: string) => void;
  allFilesSelected?: boolean;
  onSelectAllFiles?: () => void;
  repositoryFullNames?: readonly string[];
  selectedRepositoryFullName?: string | null;
  onRepositoryChange?: (repositoryFullName: string, destinationSourcePath: string) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [dialogSourcePath, setDialogSourcePath] = useState(selectedSourcePath);
  const [dialogAllFiles, setDialogAllFiles] = useState(allFilesSelected);
  const [dialogRepositoryFullName, setDialogRepositoryFullName] = useState(
    selectedRepositoryFullName ?? "",
  );
  const selectedFile = useMemo(
    () =>
      dialogAllFiles ? null : (files.find((file) => file.sourcePath === dialogSourcePath) ?? null),
    [dialogAllFiles, dialogSourcePath, files],
  );

  useEffect(() => {
    if (open) {
      setSearchQuery("");
      setDialogSourcePath(selectedSourcePath);
      setDialogAllFiles(allFilesSelected);
      setDialogRepositoryFullName(selectedRepositoryFullName ?? "");
    }
  }, [allFilesSelected, open, selectedRepositoryFullName, selectedSourcePath]);

  const commitRepositorySelection = (destinationSourcePath: string) => {
    if (!onRepositoryChange || !dialogRepositoryFullName) {
      return;
    }

    onRepositoryChange(dialogRepositoryFullName, destinationSourcePath);
  };

  const handleOpenSelectedFile = () => {
    if (dialogAllFiles) {
      commitRepositorySelection(CONTENT_EDITOR_ALL_FILES_SOURCE_PATH);
      onSelectAllFiles?.();
      setOpen(false);
      return;
    }

    if (!selectedFile) {
      return;
    }

    commitRepositorySelection(selectedFile.sourcePath);
    onSelectFile(selectedFile.sourcePath);
    setOpen(false);
  };

  const handleActivateFile = (sourcePath: string) => {
    commitRepositorySelection(sourcePath);
    setDialogAllFiles(false);
    onSelectFile(sourcePath);
    setOpen(false);
  };

  const triggerLabel = allFilesSelected
    ? intl.formatMessage(filePickerMessages.allFiles)
    : contentEditorSourcePathDisplayName(selectedSourcePath);
  const triggerTitle = allFilesSelected ? triggerLabel : selectedSourcePath;

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="compact"
              width="shrink"
              align="start"
              font="mono"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            />
          }
        >
          <VisuallyHidden>
            <FormattedMessage {...filePickerMessages.sourceFileAriaLabel} />
          </VisuallyHidden>
          {allFilesSelected || !selectedSourcePath ? (
            <FilesIcon className="size-4 text-muted-foreground" />
          ) : (
            <FileKindIcon path={selectedSourcePath} size="small" />
          )}
          <Text tagName="span" maxWidth="10rem" lineClamp={1} size="inherit">
            {triggerLabel}
          </Text>
        </TooltipTrigger>
        <TooltipContent>{triggerTitle}</TooltipContent>
      </Tooltip>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        size="2xl"
        title={<FormattedMessage {...filePickerMessages.chooseSourceFileTitle} />}
        description={<FormattedMessage {...filePickerMessages.chooseSourceFileDescription} />}
        top={
          <>
            <SearchField
              size="sm"
              label={intl.formatMessage(projectFilesTreeMessages.searchFiles)}
              placeholder={intl.formatMessage(projectFilesTreeMessages.searchFiles)}
              value={searchQuery}
              onValueChange={setSearchQuery}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
            {onSelectAllFiles ? (
              <Button
                type="button"
                variant={dialogAllFiles ? "secondary" : "ghost"}
                size="sm"
                align="start"
                aria-pressed={dialogAllFiles}
                onClick={() => {
                  setDialogAllFiles(true);
                  setDialogSourcePath("");
                }}
              >
                <FilesIcon data-icon="inline-start" />
                <FormattedMessage {...filePickerMessages.allFiles} />
              </Button>
            ) : null}
          </>
        }
        properties={
          repositoryFullNames && repositoryFullNames.length > 0 ? (
            <RepositoryMenu
              repositoryFullNames={repositoryFullNames}
              value={dialogRepositoryFullName || null}
              onValueChange={setDialogRepositoryFullName}
            />
          ) : null
        }
        submitIcon={<FolderOpenIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...filePickerMessages.openFile} />}
        submitDisabled={!dialogAllFiles && !selectedFile}
        onSubmit={handleOpenSelectedFile}
      >
        <Box height="list">
          <ProjectFilesTree
            files={files}
            selectedSourcePath={dialogAllFiles ? "" : dialogSourcePath}
            onSelectFile={(sourcePath) => {
              setDialogAllFiles(false);
              setDialogSourcePath(sourcePath);
            }}
            onActivateFile={handleActivateFile}
            fileProgress={fileProgress}
            searchQuery={searchQuery}
            ariaLabel={intl.formatMessage(filePickerMessages.sourceFilesAriaLabel)}
            fillHeight
          />
        </Box>
      </FormDialog>
    </>
  );
}
