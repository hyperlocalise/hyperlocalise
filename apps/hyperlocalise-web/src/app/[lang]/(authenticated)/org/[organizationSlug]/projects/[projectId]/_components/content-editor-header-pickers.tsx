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
import { FolderOpenIcon, StackIcon } from "@phosphor-icons/react";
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
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <Button
                  variant="outline"
                  size="sm"
                  width="full"
                  align="start"
                  className="h-8 max-w-44 font-mono text-xs"
                  aria-label={intl.formatMessage(
                    contentEditorHeaderPickersMessages.sourceFileAriaLabel,
                  )}
                />
              }
            />
          }
        >
          <FilePickerIcon className="size-4 text-muted-foreground" />
          <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
            {triggerLabel}
          </Text>
        </TooltipTrigger>
        <TooltipContent>{triggerTitle}</TooltipContent>
      </Tooltip>
      <DialogContent size="3xl" padding="0" spacing="0" scroll="body" height="tall">
        <DialogHeader inset="standard">
          <DialogTitle>
            <FormattedMessage {...contentEditorHeaderPickersMessages.chooseSourceFileTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...contentEditorHeaderPickersMessages.chooseSourceFileDescription} />
          </DialogDescription>
        </DialogHeader>

        <Box
          display="flex"
          minHeight="0"
          flexSize="grow"
          flexDirection="column"
          spacing="2u"
          overflow="hidden"
          paddingX="3u"
          paddingY="1u"
        >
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
            <Box display="flex" flexSize="fixed" flexDirection="column" spacing="0.75u">
              <Text size="xxsmall" weight="medium" tone="subtle" capitalization="label">
                <FormattedMessage {...contentEditorHeaderPickersMessages.repositoryDialogLabel} />
              </Text>
              <ContentEditorRepositorySelect
                repositoryFullNames={repositoryFullNames}
                selectedRepositoryFullName={dialogRepositoryFullName || null}
                onRepositoryChange={setDialogRepositoryFullName}
              />
            </Box>
          ) : null}

          <Box
            minHeight="0"
            flexSize="grow"
            overflow="hidden"
            borderRadius="medium"
            border="standard"
            background="canvas"
          >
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
          </Box>
        </Box>

        <DialogFooter inset="standard" divider>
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
    <Select
      value={selectedOption?.locale ?? null}
      onValueChange={(next) => {
        if (next) {
          onTargetLocaleChange(next);
        }
      }}
      items={options.map((option) => ({
        value: option.locale,
        label: option.label,
        keywords: [option.searchValue],
      }))}
      disabled={targetLocales.length <= 1}
    >
      <SelectTrigger
        size="sm"
        leading={<LocaleOptionFlag flag={selectedOption?.flag ?? null} />}
        width="2xs"
        font="mono"
        textSize="xsmall"
        aria-label={intl.formatMessage(contentEditorHeaderPickersMessages.targetLocaleAriaLabel)}
      >
        <Text tagName="span" flexSize="grow" lineClamp={1} alignment="start" size="inherit">
          {selectedTargetLocale ||
            intl.formatMessage(contentEditorHeaderPickersMessages.localePlaceholder)}
        </Text>
      </SelectTrigger>
      <SelectContent
        width="content"
        align="start"
        searchPlaceholder={intl.formatMessage(contentEditorHeaderPickersMessages.searchLocales)}
        empty={<FormattedMessage {...contentEditorHeaderPickersMessages.noMatchingLocales} />}
      >
        {options.map((option) => (
          <SelectItem
            key={option.locale}
            value={option.locale}
            label={option.label}
            leading={<LocaleOptionFlag flag={option.flag} />}
            trailing={intl.formatMessage(contentEditorHeaderPickersMessages.localeCode, {
              locale: option.locale,
            })}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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
        <Text tagName="span" lineClamp={1} size="inherit">
          <FormattedMessage
            {...contentEditorHeaderPickersMessages.allRepositories}
            values={{ count }}
          />
        </Text>
      </>
    );
  }
  const { provider, fullName } = parseRepositorySelectValue(value);
  return (
    <>
      <RepositoryProviderIcon provider={provider} className="size-4 shrink-0" />
      <Text tagName="span" lineClamp={1} size="inherit">
        {fullName}
      </Text>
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
        size="sm"
        width="full"
        font="mono"
        textSize="xsmall"
        aria-label={intl.formatMessage(
          contentEditorHeaderPickersMessages.githubRepositoryAriaLabel,
        )}
      >
        {selectedRepositoryFullName ? (
          <Box
            tagName="span"
            display="flex"
            minWidth="0"
            flexSize="grow"
            alignY="center"
            spacing="1u"
          >
            <RepositorySelectValueLabel
              value={selectedRepositoryFullName}
              count={repositoryCount}
            />
          </Box>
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
