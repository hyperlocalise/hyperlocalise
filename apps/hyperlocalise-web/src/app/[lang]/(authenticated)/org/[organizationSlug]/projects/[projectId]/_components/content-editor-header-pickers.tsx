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
import { useEffect, useMemo, useState } from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { CaretUpDownIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type {
  ProjectFileProgressRecord,
  ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";

import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";

import { ProjectFilesTree } from "../files/_components/project-files-tree";
import { contentEditorHeaderPickersMessages } from "./content-editor-header-pickers.messages";

function FilePickerIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      className={className}
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h8" />
      <path d="M8 17h5" />
    </svg>
  );
}

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.54 2.87 8.39 6.84 9.75.5.1.68-.22.68-.49 0-.24-.01-1.04-.01-1.89-2.78.62-3.37-1.21-3.37-1.21-.45-1.19-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.37-2.22-.26-4.55-1.14-4.55-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.35 9.35 0 0 1 12 7.01c.85 0 1.71.12 2.51.34 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.81-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.59.69.49A10.18 10.18 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
    </svg>
  );
}

function LocaleIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      className={className}
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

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
  files: ProjectFileRecord[];
  fileProgress?: readonly ProjectFileProgressRecord[];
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
  const showRepositorySelect = Boolean(repositoryFullNames && repositoryFullNames.length > 0);

  useEffect(() => {
    if (open) {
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
    ? intl.formatMessage(contentEditorHeaderPickersMessages.allFiles)
    : contentEditorSourcePathDisplayName(selectedSourcePath);
  const triggerTitle = allFilesSelected ? triggerLabel : selectedSourcePath;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="h-8 max-w-44 shrink-0 justify-start font-mono text-xs"
            title={triggerTitle}
            aria-label={intl.formatMessage(contentEditorHeaderPickersMessages.sourceFileAriaLabel)}
          />
        }
      >
        <FilePickerIcon className="size-4 text-muted-foreground" />
        <span className="min-w-0 truncate">{triggerLabel}</span>
      </DialogTrigger>
      <DialogContent className="flex h-[min(720px,calc(100svh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="shrink-0 gap-2 px-6 pt-6 pe-12 pb-4">
          <DialogTitle>
            <FormattedMessage {...contentEditorHeaderPickersMessages.chooseSourceFileTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...contentEditorHeaderPickersMessages.chooseSourceFileDescription} />
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-6 py-2">
          {onSelectAllFiles ? (
            <Button
              type="button"
              variant={dialogAllFiles ? "default" : "outline"}
              className="h-9 shrink-0 justify-start"
              onClick={() => {
                setDialogAllFiles(true);
                setDialogSourcePath("");
              }}
            >
              <FormattedMessage {...contentEditorHeaderPickersMessages.allFiles} />
            </Button>
          ) : null}

          {showRepositorySelect && repositoryFullNames ? (
            <div className="flex shrink-0 flex-col gap-1.5">
              <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                <FormattedMessage
                  {...contentEditorHeaderPickersMessages.githubRepositoryDialogLabel}
                />
              </p>
              <ContentEditorRepositorySelect
                repositoryFullNames={repositoryFullNames}
                selectedRepositoryFullName={dialogRepositoryFullName || null}
                onRepositoryChange={setDialogRepositoryFullName}
              />
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-background">
            <ProjectFilesTree
              files={files}
              selectedSourcePath={dialogAllFiles ? "" : dialogSourcePath}
              onSelectFile={(sourcePath) => {
                setDialogAllFiles(false);
                setDialogSourcePath(sourcePath);
              }}
              onActivateFile={handleActivateFile}
              fileProgress={fileProgress}
              ariaLabel={intl.formatMessage(
                contentEditorHeaderPickersMessages.sourceFilesAriaLabel,
              )}
              fillHeight
            />
          </div>
        </div>

        <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 pt-4 pb-6 sm:justify-end">
          <Button variant="outline" onClick={() => setOpen(false)}>
            <FormattedMessage {...contentEditorHeaderPickersMessages.cancel} />
          </Button>
          <Button onClick={handleOpenSelectedFile} disabled={!dialogAllFiles && !selectedFile}>
            <FolderOpenIcon data-icon="inline-start" />
            <FormattedMessage {...contentEditorHeaderPickersMessages.openFile} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ContentEditorLocaleSelect({
  targetLocales,
  selectedTargetLocale,
  onTargetLocaleChange,
}: {
  targetLocales: string[];
  selectedTargetLocale: string;
  onTargetLocaleChange: (targetLocale: string) => void;
}) {
  const intl = useIntl();
  const options = useMemo<ContentEditorLocaleOption[]>(
    () =>
      targetLocales.map((locale) => ({
        locale,
        label: formatLocaleDisplayName(intl, locale),
        searchValue: formatLocaleOptionLabel(intl, locale),
        flag: getLocaleFlagEmoji(locale),
      })),
    [intl, targetLocales],
  );
  const selectedOption = options.find((option) => option.locale === selectedTargetLocale) ?? null;

  return (
    <Combobox
      items={options}
      value={selectedOption}
      onValueChange={(next) => {
        if (next) {
          onTargetLocaleChange(next.locale);
        }
      }}
      itemToStringLabel={(option) => option.searchValue}
      isItemEqualToValue={(item, value) => item.locale === value.locale}
      disabled={targetLocales.length <= 1}
    >
      <ComboboxPrimitive.Trigger
        className="flex h-8 w-auto max-w-36 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-input/30 px-3 font-mono text-xs whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-input/50"
        aria-label={intl.formatMessage(contentEditorHeaderPickersMessages.targetLocaleAriaLabel)}
      >
        <LocaleOptionFlag flag={selectedOption?.flag ?? null} />
        <span className="truncate">
          {selectedTargetLocale ||
            intl.formatMessage(contentEditorHeaderPickersMessages.localePlaceholder)}
        </span>
        <CaretUpDownIcon className="pointer-events-none size-4 shrink-0 text-muted-foreground" />
      </ComboboxPrimitive.Trigger>
      <ComboboxContent className="w-max min-w-[17rem] max-w-[min(22rem,calc(100vw-2rem))]">
        <ComboboxInput
          showTrigger={false}
          placeholder={intl.formatMessage(contentEditorHeaderPickersMessages.searchLocales)}
          aria-label={intl.formatMessage(contentEditorHeaderPickersMessages.searchLocales)}
        />
        <ComboboxEmpty>
          <FormattedMessage {...contentEditorHeaderPickersMessages.noMatchingLocales} />
        </ComboboxEmpty>
        <ComboboxList>
          {(option: ContentEditorLocaleOption) => (
            <ComboboxItem key={option.locale} value={option}>
              <LocaleOptionFlag flag={option.flag} />
              <span className="truncate">{option.label}</span>
              <span className="font-mono text-muted-foreground">
                {intl.formatMessage(contentEditorHeaderPickersMessages.localeCode, {
                  locale: option.locale,
                })}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

type ContentEditorLocaleOption = {
  locale: string;
  label: string;
  searchValue: string;
  flag: string | null;
};

function LocaleOptionFlag({ flag }: { flag: string | null }) {
  if (!flag) {
    return <LocaleIcon className="size-4 shrink-0 text-muted-foreground" />;
  }
  return (
    <span aria-hidden="true" className="w-4 shrink-0 text-center text-sm leading-none">
      {flag}
    </span>
  );
}

export function ContentEditorRepositorySelect({
  repositoryFullNames,
  selectedRepositoryFullName,
  onRepositoryChange,
}: {
  repositoryFullNames: readonly string[];
  selectedRepositoryFullName: string | null;
  onRepositoryChange: (repositoryFullName: string) => void;
}) {
  const intl = useIntl();

  const handleValueChange = (repositoryFullName: string | null) => {
    if (repositoryFullName) {
      onRepositoryChange(repositoryFullName);
    }
  };

  return (
    <Select
      value={selectedRepositoryFullName || null}
      onValueChange={handleValueChange}
      disabled={repositoryFullNames.length <= 1}
    >
      <SelectTrigger
        className="h-8 w-full min-w-0 font-mono text-xs"
        aria-label={intl.formatMessage(
          contentEditorHeaderPickersMessages.githubRepositoryAriaLabel,
        )}
      >
        <GitHubMark className="size-4 text-muted-foreground" />
        <SelectValue
          placeholder={intl.formatMessage(contentEditorHeaderPickersMessages.githubRepoPlaceholder)}
        />
      </SelectTrigger>
      <SelectContent>
        {repositoryFullNames.map((repositoryFullName) => (
          <SelectItem
            key={repositoryFullName}
            value={repositoryFullName}
            label={repositoryFullName}
          >
            <GitHubMark className="size-4 text-muted-foreground" />
            {repositoryFullName}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
