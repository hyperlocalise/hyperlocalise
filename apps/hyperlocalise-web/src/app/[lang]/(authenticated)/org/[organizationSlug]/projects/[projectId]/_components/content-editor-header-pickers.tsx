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
import { CaretUpDownIcon, FolderOpenIcon, StackIcon } from "@phosphor-icons/react";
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
import { RepositoryProviderIcon } from "../../../_components/repository-provider-icon";
import { ALL_CONTENT_EDITOR_REPOSITORIES } from "../jobs/[jobId]/strings/_components/select-job-content-editor-repository";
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
            width="full"
            align="start"
            className="h-8 max-w-44 font-mono text-xs"
            title={triggerTitle}
            aria-label={intl.formatMessage(contentEditorHeaderPickersMessages.sourceFileAriaLabel)}
          />
        }
      >
        <FilePickerIcon className="size-4 text-muted-foreground" />
        <span className="min-w-0 truncate">{triggerLabel}</span>
      </DialogTrigger>
      <DialogContent
        size="3xl"
        padding="0"
        spacing="0"
        className="flex h-[min(720px,calc(100svh-2rem))] flex-col overflow-hidden"
      >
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
              align="start"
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
              <p className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                <FormattedMessage {...contentEditorHeaderPickersMessages.repositoryDialogLabel} />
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
        className="flex h-8 w-auto max-w-36 shrink-0 lg:w-32 items-center gap-1.5 rounded-lg border border-input bg-input/30 px-3 font-mono text-xs whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-input/50"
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

function parseRepositorySelectValue(value: string) {
  const separator = value.indexOf(":");
  const provider = separator > 0 ? value.slice(0, separator) : "github";
  return {
    provider: (provider === "gitlab" || provider === "bitbucket" ? provider : "github") as
      | "github"
      | "gitlab"
      | "bitbucket",
    fullName: separator > 0 ? value.slice(separator + 1) : value,
  };
}

function RepositorySelectValueLabel({ value, count }: { value: string; count: number }) {
  if (value === ALL_CONTENT_EDITOR_REPOSITORIES) {
    return (
      <>
        <StackIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="truncate">
          <FormattedMessage
            {...contentEditorHeaderPickersMessages.allRepositories}
            values={{ count }}
          />
        </span>
      </>
    );
  }
  const { provider, fullName } = parseRepositorySelectValue(value);
  return (
    <>
      <RepositoryProviderIcon provider={provider} className="size-4 shrink-0" />
      <span className="truncate">{fullName}</span>
    </>
  );
}

/**
 * Picks the repositories String Context searches for the open file. Values are
 * `provider:fullName` keys, or "all" to search every repository of the project.
 */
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
  const repositoryCount = repositoryFullNames.filter(
    (value) => value !== ALL_CONTENT_EDITOR_REPOSITORIES,
  ).length;

  const handleValueChange = (value: string | null) => {
    if (value) {
      onRepositoryChange(value);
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
        {selectedRepositoryFullName ? (
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <RepositorySelectValueLabel
              value={selectedRepositoryFullName}
              count={repositoryCount}
            />
          </span>
        ) : (
          <SelectValue
            placeholder={intl.formatMessage(
              contentEditorHeaderPickersMessages.githubRepoPlaceholder,
            )}
          />
        )}
      </SelectTrigger>
      <SelectContent>
        {repositoryFullNames.map((value) => (
          <SelectItem
            key={value}
            value={value}
            label={
              value === ALL_CONTENT_EDITOR_REPOSITORIES
                ? intl.formatMessage(contentEditorHeaderPickersMessages.allRepositories, {
                    count: repositoryCount,
                  })
                : parseRepositorySelectValue(value).fullName
            }
          >
            <RepositorySelectValueLabel value={value} count={repositoryCount} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
