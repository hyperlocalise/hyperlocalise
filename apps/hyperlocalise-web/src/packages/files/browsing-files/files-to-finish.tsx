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
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { FileLabel } from "@/components/ui/file-label";
import { shortFolderPath, splitFilePath } from "@/components/ui/file-path";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Meter } from "@/components/ui/meter";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Text, Title } from "@/components/ui/typography";

import {
  projectFileBar,
  projectFileWorkLeft,
} from "./arranging-rows/project-files-tree-decoration";
import type { FileProgress } from "./browsed-file";
import { filesToFinishMessages as messages } from "./files-to-finish.messages";
import { filesWithWorkLeft, isFileTranslated } from "./files-work";

/** More than this is a list to search in, which is what the Files page is for. */
const SHOWN_FILES = 8;

/** A file and its work in one language. */
export type FileToFinish = FileProgress & { sourcePath: string };

/**
 * The files that still have work in one language: what kind each one is, where it is, and how many of
 * its strings are left or wait for review. The most work comes first.
 */
export function FilesToFinish({
  files,
  isLoading = false,
  isError = false,
  isRetrying = false,
  onRetry,
  layout = "columns",
  summary,
  renderLink,
  renderFilesPageLink,
}: {
  /** Every file of the project with its progress, finished ones too. */
  files: readonly FileToFinish[];
  isLoading?: boolean;
  isError?: boolean;
  isRetrying?: boolean;
  onRetry?: () => void;
  /** `stacked` puts what is left under the name, for a phone or a side panel. */
  layout?: "columns" | "stacked";
  /** How much of the language is done, at the end of the heading. */
  summary?: ReactNode;
  /** The link that opens a file where its work is. Left out where files don't open. */
  renderLink?: (
    file: FileToFinish,
    work: "untranslated" | "needs_review",
  ) => ReactElement<ComponentProps<"a">>;
  /** Leads to the Files page, for the files that are not shown here. */
  renderFilesPageLink?: (label: ReactNode) => ReactNode;
}) {
  const left = filesWithWorkLeft(files);
  const shown = left.slice(0, SHOWN_FILES);

  return (
    <Rows spacing="1u">
      <Row spacing="2u" spacingY="0.5u" alignY="center" alignX="spaceBetween" wrap="wrap">
        <Title tagName="h3" typographyRole="row-title">
          {isLoading || isError || left.length === 0 ? (
            <FormattedMessage {...messages.heading} />
          ) : (
            <FormattedMessage {...messages.headingCount} values={{ count: left.length }} />
          )}
        </Title>
        {summary}
      </Row>
      {isLoading ? (
        <LoadingRows
          label={<FormattedMessage {...messages.loading} />}
          density="two-lines"
          rows={3}
          icon
          value
          frame="outline"
        />
      ) : isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={onRetry}
          retrying={isRetrying}
        />
      ) : left.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...(files.length === 0 ? messages.noFiles : messages.allApproved)} />
        </Text>
      ) : (
        <List
          variant="divided"
          density="compact"
          frame="card"
          size="small"
          itemHover={renderLink !== undefined}
        >
          {shown.map((file) => (
            <ListItem key={file.externalResourceId ?? file.sourcePath}>
              <FileWithWork
                file={file}
                layout={layout}
                link={renderLink?.(file, isFileTranslated(file) ? "needs_review" : "untranslated")}
              />
            </ListItem>
          ))}
        </List>
      )}
      {!isLoading && left.length > shown.length
        ? renderFilesPageLink?.(
            <FormattedMessage
              {...messages.moreInFiles}
              values={{ count: left.length - shown.length }}
            />,
          )
        : null}
    </Rows>
  );
}

function FileWithWork({
  file,
  layout,
  link,
}: {
  file: FileToFinish;
  layout: "columns" | "stacked";
  link: ReactElement<ComponentProps<"a">> | undefined;
}) {
  const intl = useIntl();
  const work = projectFileWorkLeft({}, file, intl);
  const bar = projectFileBar({}, file);
  const badge = work ? (
    <StatusBadge status={(work.mark ?? "queued") as StatusKind}>{work.text}</StatusBadge>
  ) : null;
  const meter = bar ? (
    // The count beside it says what is left.
    <Meter
      segments={[
        { value: bar.approved, tone: "positive" },
        { value: bar.translated - bar.approved, tone: "warning" },
      ]}
    />
  ) : null;

  if (layout === "stacked") {
    const folder = shortFolderPath(splitFilePath(file.sourcePath).folders);
    return (
      <FileLabel path={file.sourcePath} render={link} linkFillsItem detail={folder || undefined}>
        <Box tagName="span" display="flex" flexDirection="column" spacing="0.5u" paddingTop="0.5u">
          {badge}
          {meter}
        </Box>
      </FileLabel>
    );
  }
  return (
    <Row spacing="2u" alignY="center">
      <FileLabel path={file.sourcePath} render={link} linkFillsItem />
      <Column width="9rem" alignY="center">
        {badge}
      </Column>
      <Column width="8rem" alignY="center">
        {meter}
      </Column>
    </Row>
  );
}
