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
import { FilesIcon, FolderOpenIcon, StackIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type {
  ProjectFileProgressRecord,
  ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { PropertyMenu } from "@/components/ui/property-menu";
import { SearchField } from "@/components/ui/search-field";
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
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { LanguageFlag } from "@/components/ui/language";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";

import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";

import { projectFilesTreeMessages } from "@/packages/files/browsing-files/project-files-tree.messages";
import { ProjectFilesTree } from "@/packages/files/browsing-files/project-files-tree";
import { RepositoryProviderIcon } from "@/packages/inbox/following-conversations/repository-provider-icon";
import { ALL_CONTENT_EDITOR_REPOSITORIES } from "../jobs/[jobId]/strings/_components/select-job-content-editor-repository";
import { contentEditorHeaderPickersMessages } from "./content-editor-header-pickers.messages";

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
    ? intl.formatMessage(contentEditorHeaderPickersMessages.allFiles)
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
            <FormattedMessage {...contentEditorHeaderPickersMessages.sourceFileAriaLabel} />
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
        title={<FormattedMessage {...contentEditorHeaderPickersMessages.chooseSourceFileTitle} />}
        description={
          <FormattedMessage {...contentEditorHeaderPickersMessages.chooseSourceFileDescription} />
        }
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
                <FormattedMessage {...contentEditorHeaderPickersMessages.allFiles} />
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
        submitLabel={<FormattedMessage {...contentEditorHeaderPickersMessages.openFile} />}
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
            ariaLabel={intl.formatMessage(contentEditorHeaderPickersMessages.sourceFilesAriaLabel)}
            fillHeight
          />
        </Box>
      </FormDialog>
    </>
  );
}

/** The repositories that Find context searches, as a value above the buttons of the dialog. */
function RepositoryMenu({
  repositoryFullNames,
  value,
  onValueChange,
}: {
  repositoryFullNames: readonly string[];
  value: string | null;
  onValueChange: (value: string) => void;
}) {
  const intl = useIntl();
  const count = repositoryFullNames.filter(
    (name) => name !== ALL_CONTENT_EDITOR_REPOSITORIES,
  ).length;
  const label = (name: string) =>
    name === ALL_CONTENT_EDITOR_REPOSITORIES
      ? intl.formatMessage(contentEditorHeaderPickersMessages.allRepositories, { count })
      : parseRepositorySelectValue(name).fullName;
  const icon = (name: string) =>
    name === ALL_CONTENT_EDITOR_REPOSITORIES ? (
      <StackIcon />
    ) : (
      <RepositoryProviderIcon
        provider={parseRepositorySelectValue(name).provider}
        className="size-3.5"
      />
    );

  return (
    <PropertyMenu
      name={intl.formatMessage(contentEditorHeaderPickersMessages.repositoryDialogLabel)}
      value={
        value
          ? label(value)
          : intl.formatMessage(contentEditorHeaderPickersMessages.githubRepoPlaceholder)
      }
      empty={!value}
      icon={value ? icon(value) : <StackIcon />}
      showCaret
      disabled={repositoryFullNames.length <= 1}
      searchPlaceholder={intl.formatMessage(contentEditorHeaderPickersMessages.searchRepositories)}
      groups={[
        {
          id: "repositories",
          options: repositoryFullNames.map((name) => ({
            value: name,
            label: label(name),
            icon: icon(name),
            checked: name === value,
            onSelect: () => onValueChange(name),
          })),
        },
      ]}
    />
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
        leading={
          selectedTargetLocale ? (
            <LanguageFlag locale={selectedTargetLocale} />
          ) : (
            <LocaleIcon className="size-4 shrink-0 text-muted-foreground" />
          )
        }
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
            leading={<LanguageFlag locale={option.locale} />}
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
};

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
