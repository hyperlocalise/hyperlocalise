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
import { FileLabel } from "@/components/ui/file-label";
import { ListBulletsIcon } from "@phosphor-icons/react";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { Rows } from "@/components/ui/layout/rows";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { isInternalStorageFilename } from "@/lib/projects/jobs/native-job-source-file-display";
import { supportsProviderContentEditorFile } from "@/lib/providers/capabilities/provider-content-editor-capabilities";
import { jobContentEditorQueueFilterParam } from "@/lib/projects/job-content-editor-routing";
import type { ContentEditorQueueFilter } from "@/components/content-editor/queue/content-editor-queue-filter";

import { ProjectFilesTree } from "@/packages/files/browsing-files/project-files-tree";
import { jobSourceFilesPanelMessages as messages } from "./job-source-files-panel.messages";

function sortFilesByPath(files: ProjectFileRecord[]) {
  return [...files].toSorted((a, b) =>
    a.sourcePath.localeCompare(b.sourcePath, undefined, { sensitivity: "base" }),
  );
}

function stringsHref(input: {
  organizationSlug: string;
  projectId: string;
  encodedJobId: string;
  targetLocale: string;
  sourcePath?: string;
  storedFileId?: string;
  queueFilter?: ContentEditorQueueFilter;
}) {
  const params = new URLSearchParams({
    targetLocale: input.targetLocale,
  });

  if (input.sourcePath) {
    params.set("sourcePath", input.sourcePath);
  }

  if (input.storedFileId) {
    params.set("storedFileId", input.storedFileId);
  }

  if (input.queueFilter && input.queueFilter !== "all") {
    params.set(jobContentEditorQueueFilterParam, input.queueFilter);
  }

  return `/org/${input.organizationSlug}/projects/${encodeURIComponent(input.projectId)}/jobs/${encodeURIComponent(input.encodedJobId)}/strings?${params.toString()}`;
}

function resolveTargetLocale(file: ProjectFileRecord, highlightLocale: string | null) {
  if (file.provider) {
    if (highlightLocale && file.provider.targetLocales?.includes(highlightLocale)) {
      return highlightLocale;
    }

    return file.provider.targetLocales?.[0] ?? highlightLocale;
  }

  return highlightLocale;
}

function canOpenFileInCat(
  file: ProjectFileRecord,
  sourcePath: string,
  encodedJobId: string | null | undefined,
  targetLocale: string | null,
) {
  if (!encodedJobId || !targetLocale) {
    return false;
  }

  const isProviderContentEditorFile = supportsProviderContentEditorFile(file);
  const isNativeContentEditorFile = !file.provider && Boolean(file.storedFileId);

  if (isProviderContentEditorFile) {
    return Boolean(sourcePath);
  }

  return isNativeContentEditorFile;
}

function contentEditorOpenUnavailableMessage(targetLocale: string | null, intl: IntlShape) {
  if (!targetLocale) {
    return intl.formatMessage(messages.noTargetLocaleForTaskFile);
  }

  return intl.formatMessage(messages.fileCantOpenInContentEditor);
}

export function JobSourceFilesPanel({
  organizationSlug,
  projectId,
  encodedJobId,
  files,
  isLoading,
  isError,
  errorMessage,
  emptyMessage,
  highlightLocale = null,
  queueFilter,
}: {
  organizationSlug: string;
  projectId: string;
  encodedJobId?: string | null;
  files: ProjectFileRecord[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  emptyMessage?: string;
  highlightLocale?: string | null;
  queueFilter?: ContentEditorQueueFilter;
}) {
  const intl = useIntl();
  const resolvedEmptyMessage = emptyMessage ?? intl.formatMessage(messages.defaultEmptyMessage);
  const router = useRouter();
  const failure = useFailureNotice();
  const { show: showFailure, clear: clearFailure } = failure;
  const sortedFiles = useMemo(() => sortFilesByPath(files), [files]);
  const [selectedSourcePath, setSelectedSourcePath] = useState<string | null>(null);
  const selectedFile =
    sortedFiles.find((file) => file.sourcePath === selectedSourcePath) ?? sortedFiles[0] ?? null;
  const activeSourcePath = selectedFile?.sourcePath ?? null;
  const selectedFileLabel =
    selectedFile && isInternalStorageFilename(selectedFile.sourcePath)
      ? selectedFile.filename
      : selectedFile?.sourcePath;

  const openFileInCat = useCallback(
    (sourcePath: string) => {
      if (!encodedJobId) {
        return;
      }

      const file = sortedFiles.find((entry) => entry.sourcePath === sourcePath);
      if (!file) {
        return;
      }

      const targetLocale = resolveTargetLocale(file, highlightLocale);
      if (!canOpenFileInCat(file, sourcePath, encodedJobId, targetLocale)) {
        showFailure(
          intl.formatMessage(messages.openFileFailed, { filename: file.filename }),
          contentEditorOpenUnavailableMessage(targetLocale, intl),
        );
        return;
      }

      router.push(
        stringsHref({
          organizationSlug,
          projectId,
          encodedJobId,
          targetLocale: targetLocale as string,
          queueFilter,
          ...(supportsProviderContentEditorFile(file)
            ? { sourcePath }
            : { storedFileId: file.storedFileId as string }),
        }),
      );
    },
    [
      encodedJobId,
      highlightLocale,
      intl,
      organizationSlug,
      projectId,
      queueFilter,
      router,
      showFailure,
      sortedFiles,
    ],
  );

  const handleSelectFile = useCallback(
    (sourcePath: string) => {
      setSelectedSourcePath(sourcePath);
      clearFailure();
    },
    [clearFailure],
  );

  const selectedTargetLocale = selectedFile
    ? resolveTargetLocale(selectedFile, highlightLocale)
    : null;
  const canViewStrings = Boolean(
    selectedFile &&
    activeSourcePath &&
    canOpenFileInCat(selectedFile, activeSourcePath, encodedJobId, selectedTargetLocale),
  );
  const stringsHrefForSelected =
    canViewStrings && selectedFile && activeSourcePath && encodedJobId && selectedTargetLocale
      ? stringsHref({
          organizationSlug,
          projectId,
          encodedJobId,
          targetLocale: selectedTargetLocale,
          queueFilter,
          ...(supportsProviderContentEditorFile(selectedFile)
            ? { sourcePath: activeSourcePath }
            : { storedFileId: selectedFile.storedFileId as string }),
        })
      : null;

  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="2u"
      tagName="section"
      borderRadius="medium"
      border="standard"
      background="surface"
      padding="2u"
    >
      <Title tagName="h2" typographyRole="card-title">
        <FormattedMessage {...messages.sourceFilesHeading} />
      </Title>

      {isLoading ? (
        <Box>
          <Skeleton height={80} width="full" />
        </Box>
      ) : null}

      {isError ? (
        <Text size="small" tone="critical">
          {errorMessage ?? intl.formatMessage(messages.unableToLoadSourceFiles)}
        </Text>
      ) : null}

      {!isLoading && !isError && sortedFiles.length === 0 ? (
        <Text size="small" tone="subtle">
          {resolvedEmptyMessage}
        </Text>
      ) : null}

      {!isLoading && !isError && sortedFiles.length > 0 ? (
        <Rows spacing="1u">
          {encodedJobId ? (
            <Box
              display="flex"
              spacing="1u"
              alignY="center"
              alignX="spaceBetween"
              collapseBelow="small"
              border="standard"
              borderRadius="medium"
              background="canvas"
              paddingX="2u"
              paddingY="1.5u"
            >
              <Box minWidth="0">
                {selectedFileLabel ? (
                  <FileLabel path={selectedFileLabel} format={selectedFile?.provider?.format} />
                ) : null}
                <TypographyP size="xsmall" tone="subtle">
                  {selectedTargetLocale ? (
                    <FormattedMessage
                      {...messages.contentEditorWorkspaceHintWithLocale}
                      values={{
                        targetLocale: <Language locale={selectedTargetLocale} show="code" />,
                      }}
                    />
                  ) : (
                    <FormattedMessage {...messages.noTargetLocaleForTaskFile} />
                  )}
                </TypographyP>
              </Box>
              <Button
                type="button"
                size="sm"

                disabled={!stringsHrefForSelected}
                render={stringsHrefForSelected ? <Link href={stringsHrefForSelected} /> : undefined}
              >
                <ListBulletsIcon />
                <FormattedMessage {...messages.openEditor} />
              </Button>
            </Box>
          ) : null}
          <Box
            overflow="hidden"
            borderRadius="medium"
            border="standard"
            background="canvas"
            padding="1u"
          >
            <ProjectFilesTree
              ariaLabel={intl.formatMessage(messages.jobSourceFilesAriaLabel)}
              files={sortedFiles}
              selectedSourcePath={activeSourcePath}
              onSelectFile={handleSelectFile}
              onActivateFile={encodedJobId ? openFileInCat : undefined}
            />
          </Box>
          {failure.notice}
        </Rows>
      ) : null}
    </Box>
  );
}
