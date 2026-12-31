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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { BackIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { fileKindAndSize } from "@/components/ui/file-drop-area";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useAction } from "@/hooks/use-action";
import { jobReferenceFilesMessages } from "@/packages/jobs/attaching-files/job-reference-files.messages";

import type { ReferenceFileContent } from "./reference-file-content";
import { referenceFileViewer } from "./reference-file-kind";
import { ReferenceFileViewerPane } from "./reference-file-viewer-pane";
import { referenceFilesPanelMessages as messages } from "./reference-files-panel.messages";

export type ReferenceFile = { id: string; filename: string; byteSize: number };

/** The file people are reading, and how far it is. */
export type OpenReferenceFile = {
  fileId: string;
  status: "opening" | "ready" | "failed";
  content: ReferenceFileContent | null;
};

/**
 * The files that go with a job, to read beside its strings. It shows the list, or the open file in
 * place of it. A job's only file has no list to go back to.
 */
export function ReferenceFilesPanel<Item extends ReferenceFile>({
  files,
  open,
  onOpen,
  onClose,
  onDownload,
}: {
  files: readonly Item[];
  open: OpenReferenceFile | null;
  /** Also tries again after opening failed. */
  onOpen: (file: Item) => void;
  onClose: () => void;
  onDownload: (file: Item) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [failedDownloadId, setFailedDownloadId] = useState<string | null>(null);
  const download = useAction({
    onStart: () => setFailedDownloadId(null),
    run: onDownload,
    onFail: (file) => setFailedDownloadId(file.id),
  });
  const openFile = files.find((file) => file.id === open?.fileId);

  const downloadFailure = (file: Item) =>
    failedDownloadId === file.id ? (
      <Box paddingX="1.5u" paddingY="1u">
        <FailureNotice
          title={intl.formatMessage(jobReferenceFilesMessages.downloadFailed, {
            name: file.filename,
          })}
        />
      </Box>
    ) : null;

  const downloadButton = (file: Item) => (
    <Button
      type="button"
      variant="quiet"
      size="icon-sm"
      pending={download.isPending && download.input?.id === file.id}
      aria-label={intl.formatMessage(jobReferenceFilesMessages.download, { name: file.filename })}
      onClick={() => download.start(file)}
    >
      <DownloadSimpleIcon />
    </Button>
  );

  if (open && openFile) {
    return (
      <Box display="flex" flexDirection="column" flexSize="grow" minHeight="0" minWidth="0">
        <Box flexSize="fixed" border="bottom" paddingX="1u" paddingY="0.5u">
          <Row spacing="0.5u" alignY="center">
            {files.length > 1 ? (
              <Button
                type="button"
                variant="quiet"
                size="icon-sm"
                aria-label={intl.formatMessage(messages.back)}
                onClick={onClose}
              >
                <BackIcon />
              </Button>
            ) : null}
            <Box flexSize="grow" minWidth="0" paddingX="0.5u">
              <Text tagName="div" size="small" weight="medium">
                <MiddleCutText>{openFile.filename}</MiddleCutText>
              </Text>
            </Box>
            {downloadButton(openFile)}
          </Row>
        </Box>
        {downloadFailure(openFile)}
        <OpenFileBody
          file={openFile}
          open={open}
          onRetry={() => onOpen(openFile)}
          onDownload={() => download.start(openFile)}
        />
      </Box>
    );
  }

  return (
    <ScrollArea height="fill">
      <Rows spacing="0.5u">
        <Box paddingX="1.5u" paddingTop="1.5u">
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.hint} />
          </Text>
        </Box>
        <List spacing="0">
          {files.map((file) => (
            <ListItem key={file.id}>
              <Box paddingX="0.5u">
                <Row spacing="0.5u" alignY="center">
                  <Box flexSize="grow" minWidth="0">
                    <Button
                      type="button"
                      variant="ghost"
                      width="full"
                      height="content"
                      align="start"
                      weight="regular"
                      onClick={() => onOpen(file)}
                    >
                      <Box paddingY="0.5u" width="full" minWidth="0">
                        <Row spacing="1u" alignY="center">
                          {/* The line below the name says the kind in words. */}
                          <Box display="flex" flexSize="fixed" aria-hidden>
                            <FileKindIcon path={file.filename} size="medium" />
                          </Box>
                          <Box flexSize="grow" minWidth="0">
                            <Text
                              tagName="div"
                              size="small"
                              weight="medium"
                              lineClamp={2}
                              breakBehavior="anywhere"
                            >
                              {file.filename}
                            </Text>
                            <Text tagName="div" size="xsmall" tone="subtle">
                              {fileKindAndSize(intl, { name: file.filename, size: file.byteSize })}
                            </Text>
                          </Box>
                        </Row>
                      </Box>
                    </Button>
                  </Box>
                  {downloadButton(file)}
                </Row>
              </Box>
              {downloadFailure(file)}
            </ListItem>
          ))}
        </List>
      </Rows>
    </ScrollArea>
  );
}

function OpenFileBody({
  file,
  open,
  onRetry,
  onDownload,
}: {
  file: ReferenceFile;
  open: OpenReferenceFile;
  onRetry: () => void;
  onDownload: () => void;
}) {
  if (!referenceFileViewer(file.filename)) {
    return (
      <Box
        display="flex"
        flexDirection="column"
        alignX="center"
        alignY="center"
        spacing="2u"
        paddingX="3u"
        paddingY="6u"
        textAlign="center"
      >
        <FileKindIcon path={file.filename} size="large" />
        <Text size="small" tone="subtle" wrapStyle="pretty" maxWidth="20rem">
          <FormattedMessage {...messages.noPreview} />
        </Text>
        <Button type="button" variant="outline" size="sm" onClick={onDownload}>
          <DownloadSimpleIcon data-icon="inline-start" />
          <FormattedMessage {...messages.downloadFile} />
        </Button>
      </Box>
    );
  }
  if (open.status === "failed") {
    return (
      <LoadError
        frame="none"
        title={<FormattedMessage {...messages.openFailed} values={{ name: file.filename }} />}
        onRetry={onRetry}
      />
    );
  }
  if (open.status === "opening" || !open.content) {
    return (
      <Box
        display="flex"
        flexSize="grow"
        alignX="center"
        alignY="center"
        paddingY="6u"
        role="status"
      >
        <Spinner size="lg" tone="subtle" aria-hidden />
        <VisuallyHidden>
          <FormattedMessage {...messages.opening} values={{ name: file.filename }} />
        </VisuallyHidden>
      </Box>
    );
  }
  return <ReferenceFileViewerPane filename={file.filename} content={open.content} />;
}
