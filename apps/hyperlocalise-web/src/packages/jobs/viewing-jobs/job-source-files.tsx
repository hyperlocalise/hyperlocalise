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
import { type ComponentProps, type ReactElement, useMemo } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FileLabel } from "@/components/ui/file-label";
import { Language } from "@/components/ui/language";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";
import type { BrowsedFile } from "@/packages/files/browsing-files/browsed-file";
import {
  ProjectFilesTree,
  type OpenFileOptions,
} from "@/packages/files/browsing-files/project-files-tree";

import { JobFilesSection } from "./job-files-section";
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

/** The files a job translates. Each one opens in the editor. */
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
  renderLink: (editorHref: string) => ReactElement<ComponentProps<"a">>;
  /** Goes to a file's address in the editor, after a click on it in the tree. */
  onOpenEditor: (editorHref: string, options: OpenFileOptions) => void;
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
  const [firstFile] = sortedFiles;
  const hasFiles = !isLoading && !loadError && firstFile !== undefined;
  const locales = new Set(files.map((file) => describeFile(file).targetLocale));
  const [onlyLocale] = locales.size === 1 ? locales : [];

  const openFile = (sourcePath: string, options: OpenFileOptions) => {
    const file = sortedFiles.find((entry) => entry.sourcePath === sourcePath);
    if (!file) return;
    failure.clear();
    const details = describeFile(file);
    if (details.editorHref) {
      onOpenEditor(details.editorHref, options);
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

  return (
    <JobFilesSection
      title={<FormattedMessage {...messages.sourceFilesHeading} />}
      description={
        hasFiles && canOpenEditor ? (
          onlyLocale ? (
            <FormattedMessage
              {...messages.opensInLanguage}
              values={{ language: <Language locale={onlyLocale} show="name" /> }}
            />
          ) : onlyLocale === null ? (
            <FormattedMessage {...messages.noTargetLocaleForTaskFile} />
          ) : undefined
        ) : undefined
      }
    >
      {isLoading ? (
        <LoadingRows label={intl.formatMessage(messages.loading)} icon frame="outline" />
      ) : null}

      {loadError ? (
        <Text size="small" tone="critical">
          {loadError}
        </Text>
      ) : null}

      {!isLoading && !loadError && !firstFile ? (
        <Text size="small" tone="subtle">
          {emptyMessage ?? <FormattedMessage {...messages.defaultEmptyMessage} />}
        </Text>
      ) : null}

      {hasFiles && sortedFiles.length === 1 ? (
        <SingleFile
          file={firstFile}
          details={describeFile(firstFile)}
          renderLink={canOpenEditor ? renderLink : undefined}
        />
      ) : null}

      {hasFiles && sortedFiles.length > 1 ? (
        <Rows spacing="1u">
          <ProjectFilesTree
            ariaLabel={intl.formatMessage(messages.jobSourceFilesAriaLabel)}
            files={sortedFiles}
            selectedSourcePath={null}
            onOpenFile={canOpenEditor ? openFile : undefined}
          />
          {failure.notice}
        </Rows>
      ) : null}
    </JobFilesSection>
  );
}

/** One file needs no tree to find it in: its name is the link. */
function SingleFile({
  file,
  details: { name, editorHref, targetLocale },
  renderLink,
}: {
  file: BrowsedFile;
  details: JobSourceFileDetails;
  renderLink?: (editorHref: string) => ReactElement<ComponentProps<"a">>;
}) {
  return (
    <List variant="divided" frame="outline" itemHover={Boolean(renderLink && editorHref)}>
      <ListItem>
        <FileLabel
          path={name}
          format={file.provider?.format}
          render={renderLink && editorHref ? renderLink(editorHref) : undefined}
          linkFillsItem
        >
          {renderLink && !editorHref && targetLocale ? (
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.fileCantOpenInContentEditor} />
            </Text>
          ) : null}
        </FileLabel>
      </ListItem>
    </List>
  );
}
