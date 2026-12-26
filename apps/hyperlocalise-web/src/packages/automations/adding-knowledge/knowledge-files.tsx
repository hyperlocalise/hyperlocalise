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
import { useState } from "react";
import { TrashIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FilePickerButton, FileRow } from "@/components/ui/file-drop-area";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { formatFileSize } from "@/components/ui/format-file-size";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import type { SentBytes } from "@/components/ui/upload-dropzone";
import { useFileProgress } from "@/hooks/use-file-progress";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { knowledgeFilesMessages as messages } from "./knowledge-files.messages";

export type KnowledgeFile = {
  id: string;
  filename: string;
  byteSize: number;
  /** How much text could be read from it, which is what the automation searches. */
  extractedCharacterCount: number;
};

/** Why a file can't be added, when there is more to say than that it wasn't. */
export type KnowledgeFileProblem = "too_large" | "unsupported" | "limit_reached";

const PROBLEM_MESSAGES = {
  too_large: messages.knowledgeFileTooLarge,
  unsupported: messages.knowledgeFileUnsupported,
  limit_reached: messages.knowledgeFileLimitReached,
};

const fileKey = (file: KnowledgeFile) => file.id;

/** Shown in place of the files while the automation has not been saved, so has nowhere to keep them. */
export function KnowledgeFilesSaveFirst() {
  return (
    <Text size="xsmall" wrapStyle="pretty" tone="subtle">
      <FormattedMessage {...messages.knowledgeFilesSaveFirst} />
    </Text>
  );
}

/** The files an automation looks things up in, with a button to add one. */
export function KnowledgeFiles({
  files,
  status,
  maxFiles,
  accept,
  disabled,
  problemOf,
  onUpload,
  onRemove,
}: {
  files: readonly KnowledgeFile[];
  /** Whether `files` are here. */
  status: "loading" | "failed" | "ready";
  maxFiles: number;
  /** File extensions for the file picker, separated by commas. */
  accept: string;
  disabled?: boolean;
  /** What was wrong with the file, from the error `onUpload` failed with. */
  problemOf: (error: unknown) => KnowledgeFileProblem | null;
  /** Resolves with the file once `files` has it. */
  onUpload: (file: File, onSent: SentBytes) => Promise<{ id: string }>;
  onRemove: (file: KnowledgeFile) => Promise<unknown>;
}) {
  const intl = useIntl();
  const sending = useFileProgress<File>();
  const [newFile, setNewFile] = useState<{ file: File; problem?: string } | null>(null);
  const added = useDoneMark();
  const removedFile = useRemovedRow(files, fileKey);
  const deleteFailure = useFailureNotice();
  const [failedFileId, setFailedFileId] = useState<string | null>(null);

  const upload = useAction<File, { id: string }>({
    run: (file) => {
      setNewFile({ file });
      return sending.track(file, (onSent) => onUpload(file, onSent));
    },
    onDone: ({ id }) => {
      setNewFile(null);
      added.show(intl.formatMessage(doneMarkMessages.added), id);
    },
    onFail: (file, error) => {
      const problem = problemOf(error);
      const message = problem ? PROBLEM_MESSAGES[problem] : messages.knowledgeFileUploadError;
      setNewFile({ file, problem: intl.formatMessage(message) });
    },
  });
  const removal = useAction<KnowledgeFile>({
    onStart: deleteFailure.clear,
    run: onRemove,
    onDone: (_, file) => removedFile.remove(file, intl.formatMessage(doneMarkMessages.removed)),
    onFail: (file) => {
      setFailedFileId(file.id);
      deleteFailure.show(intl.formatMessage(messages.knowledgeFileDeleteError));
    },
  });

  const atLimit = files.length >= maxFiles;

  return (
    <Rows spacing="1.5u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.knowledgeFilesCount}
            values={{ count: files.length, max: maxFiles }}
          />
        </Text>
        <FilePickerButton
          accept={accept}
          includeRefused
          disabled={disabled || upload.isPending || atLimit}
          onFiles={([file]) => {
            if (file) upload.start(file);
          }}
        >
          <UploadSimpleIcon data-icon="inline-start" />
          <FormattedMessage {...messages.uploadKnowledgeFile} />
        </FilePickerButton>
      </Row>
      {status === "failed" ? (
        <Text size="xsmall" tone="critical">
          <FormattedMessage {...messages.knowledgeFilesLoadError} />
        </Text>
      ) : null}
      {removedFile.rows.length === 0 && status !== "loading" && !newFile ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.knowledgeFilesEmpty} />
        </Text>
      ) : (
        <List spacing="1u">
          {removedFile.rows.map((file) => (
            <Rows tagName="li" key={file.id} spacing="1u">
              <Box
                display="flex"
                alignY="center"
                spacing="1u"
                borderRadius="medium"
                border="standard"
                background="canvas"
                paddingX="1.5u"
                paddingY="1u"
              >
                <FileKindIcon path={file.filename} />
                <Column alignY="center">
                  <Text lineClamp={1} size="xsmall" tone="content">
                    {file.filename}
                  </Text>
                  <Text size="xxsmall" tone="subtle">
                    {formatFileSize(intl, file.byteSize)}
                    {file.extractedCharacterCount > 0
                      ? ` · ${intl.formatMessage(messages.knowledgeFileExtracted, { count: file.extractedCharacterCount })}`
                      : ` · ${intl.formatMessage(messages.knowledgeFileNoText)}`}
                  </Text>
                </Column>
                {added.markAt(file.id)}
                {removedFile.markAt(file.id) ?? (
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-sm"

                    disabled={disabled || removal.isPending}
                    aria-label={intl.formatMessage(messages.removeKnowledgeFile, {
                      filename: file.filename,
                    })}
                    onClick={() => removal.start(file)}
                  >
                    <TrashIcon className="size-4" />
                  </Button>
                )}
              </Box>
              {failedFileId === file.id ? deleteFailure.notice : null}
            </Rows>
          ))}
        </List>
      )}
      {newFile ? (
        <FileRow
          file={newFile.file}
          progress={sending.progress.get(newFile.file)}
          problem={
            newFile.problem ? (
              <Text tagName="span" size="inherit" tone="critical" role="alert">
                {newFile.problem}
              </Text>
            ) : undefined
          }
          onRemove={newFile.problem ? () => setNewFile(null) : undefined}
        />
      ) : null}
    </Rows>
  );
}
