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
import { ListBulletsIcon } from "@phosphor-icons/react";
import { type ReactElement, useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FileLabel } from "@/components/ui/file-label";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import type { BrowsedFile } from "@/packages/files/browsing-files/browsed-file";
import { ProjectFilesTree } from "@/packages/files/browsing-files/project-files-tree";

import { jobSourceFilesMessages as messages } from "./job-source-files.messages";

/** What the app knows about opening a file of a job in the editor. */
export type JobSourceFileDetails = {
  /** What to call the file: its path, or its name when the path is only an id. */
  name: string;
  /** The language the editor opens in, or null when the job has none for this file. */
  targetLocale: string | null;
  /** The file's address in the editor, or null when it can't open there. */
  editorHref: string | null;
};

/** The files a job translates, and the way into the editor for the one that is picked. */
export function JobSourceFiles<Item extends BrowsedFile>({
  files,
  isLoading = false,
  loadError,
  emptyMessage,
  canOpenEditor,
  describeFile,
  renderLink,
  onOpenEditor,
}: {
  files: Item[];
  isLoading?: boolean;
  /** What to say when the files didn't load. */
  loadError?: string;
  emptyMessage?: string;
  /** False when the reader has no way into the editor, so the files are only listed. */
  canOpenEditor: boolean;
  describeFile: (file: Item) => JobSourceFileDetails;
  renderLink: (editorHref: string) => ReactElement;
  /** Goes to a file's address in the editor, after a double click on it. */
  onOpenEditor: (editorHref: string) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const sortedFiles = useMemo(
    () =>
      files.toSorted((a, b) =>
        a.sourcePath.localeCompare(b.sourcePath, undefined, { sensitivity: "base" }),
      ),
    [files],
  );
  const [selectedSourcePath, setSelectedSourcePath] = useState<string | null>(null);
  const selectedFile =
    sortedFiles.find((file) => file.sourcePath === selectedSourcePath) ?? sortedFiles[0] ?? null;
  const selected = selectedFile ? describeFile(selectedFile) : null;
  const targetLocale = selected?.targetLocale ?? null;

  const openFile = (sourcePath: string) => {
    const file = sortedFiles.find((entry) => entry.sourcePath === sourcePath);
    if (!file) return;
    const details = describeFile(file);
    if (details.editorHref) {
      onOpenEditor(details.editorHref);
      return;
    }
    failure.show(
      intl.formatMessage(messages.openFileFailed, { filename: file.filename }),
      intl.formatMessage(
        details.targetLocale
          ? messages.fileCantOpenInContentEditor
          : messages.noTargetLocaleForTaskFile,
      ),
    );
  };

  const handleSelectFile = (sourcePath: string) => {
    setSelectedSourcePath(sourcePath);
    failure.clear();
  };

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

      {loadError ? (
        <Text size="small" tone="critical">
          {loadError}
        </Text>
      ) : null}

      {!isLoading && !loadError && sortedFiles.length === 0 ? (
        <Text size="small" tone="subtle">
          {emptyMessage ?? <FormattedMessage {...messages.defaultEmptyMessage} />}
        </Text>
      ) : null}

      {!isLoading && !loadError && sortedFiles.length > 0 ? (
        <Rows spacing="1u">
          {canOpenEditor ? (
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
                {selected ? (
                  <FileLabel path={selected.name} format={selectedFile?.provider?.format} />
                ) : null}
                <TypographyP size="xsmall" tone="subtle">
                  {targetLocale ? (
                    <FormattedMessage
                      {...messages.contentEditorWorkspaceHintWithLocale}
                      values={{
                        targetLocale: <Language locale={targetLocale} show="code" />,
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

                disabled={!selected?.editorHref}
                render={selected?.editorHref ? renderLink(selected.editorHref) : undefined}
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
              selectedSourcePath={selectedFile?.sourcePath ?? null}
              onSelectFile={handleSelectFile}
              onActivateFile={canOpenEditor ? openFile : undefined}
            />
          </Box>
          {failure.notice}
        </Rows>
      ) : null}
    </Box>
  );
}
