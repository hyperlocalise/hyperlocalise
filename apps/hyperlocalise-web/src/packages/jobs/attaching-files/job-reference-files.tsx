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
import { DownloadSimpleIcon, PaperclipIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FilePickerButton, fileKindAndSize, FileRow } from "@/components/ui/file-drop-area";
import type { FileProgress } from "@/components/ui/file-progress";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import { Row } from "@/components/ui/layout/row";
import { OperationProgress } from "@/components/ui/operation-progress";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import type { BulkProgress, BulkResult } from "@/lib/primitives/run-bulk/run-bulk";

import { JOB_REFERENCE_FILE_MAX_BYTES, JOB_REFERENCE_FILES_MAX } from "./job-reference-file-limits";
import { JobReferenceFileOpens, type JobReferenceFileOpen } from "./job-reference-file-opens";
import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";
import { referenceFilesProblem } from "./reference-files-problem";

export type JobReferenceFile = {
  id: string;
  filename: string;
  byteSize: number;
  addedBy: { userId: string; name: string; avatarUrl: string | null } | null;
  canRemove: boolean;
  /**
   * Who opened it, and who on the job hasn't. Null for people who may not manage the job, who are
   * told that managers see it.
   */
  opens?: readonly JobReferenceFileOpen[] | null;
};

/**
 * The files that go with a job for people to read, such as a brief. Hidden when there are none and
 * the person can't add any.
 */
export function JobReferenceFiles<Item extends JobReferenceFile>({
  files,
  canAdd,
  adding,
  onAdd,
  onDownload,
  onRemove,
}: {
  files: readonly Item[];
  canAdd: boolean;
  /** How far adding files is, or null when none are being added. */
  adding: {
    /** The files on their way, each with how far it is. */
    files: readonly { file: File; progress: FileProgress }[];
    /** Null once all were sent and the job's files are being read again. */
    progress: BulkProgress | null;
    isStopping: boolean;
    onStop: () => void;
  } | null;
  /** Adds the files one by one, and says which ones failed. */
  onAdd: (files: File[]) => Promise<BulkResult<File>>;
  onDownload: (file: Item) => Promise<unknown>;
  /** The message of an error it throws is shown as the reason. */
  onRemove: (file: Item) => Promise<unknown>;
}) {
  const intl = useIntl();
  const downloadFailure = useFailureNotice();
  const addFailure = useFailureNotice();
  const done = useDoneMark();
  const [removing, setRemoving] = useState<Item | null>(null);
  const [removeError, setRemoveError] = useState<unknown>(null);
  const [lastDownloadId, setLastDownloadId] = useState<string | null>(null);

  const add = async (picked: File[]) => {
    addFailure.clear();
    const result = await onAdd(picked);
    if (result.failed.length > 0) {
      addFailure.show(referenceFilesProblem(intl, result), undefined, {
        label: intl.formatMessage(operationProgressMessages.retryFailed),
        onClick: () => void add(result.failed),
      });
    } else if (result.succeeded.length > 0) {
      done.show(intl.formatMessage(doneMarkMessages.added));
    }
  };

  const download = useAction({
    onStart: downloadFailure.clear,
    run: onDownload,
    onFail: (file) =>
      downloadFailure.show(intl.formatMessage(messages.downloadFailed, { name: file.filename })),
  });

  const remove = useAction({
    onStart: () => setRemoveError(null),
    run: onRemove,
    onDone: () => setRemoving(null),
    onFail: (_, error) => setRemoveError(error),
  });

  const room = JOB_REFERENCE_FILES_MAX - files.length;
  const addButton =
    canAdd && room > 0 ? (
      <FilePickerButton
        variant={files.length === 0 ? "ghost" : "outline"}
        multiple
        maxFiles={room}
        maxSize={JOB_REFERENCE_FILE_MAX_BYTES}
        disabled={adding !== null}
        onFiles={(picked) => void add(picked)}
      >
        <PaperclipIcon data-icon="inline-start" />
        <FormattedMessage {...messages.add} />
      </FilePickerButton>
    ) : null;

  const progress = adding ? (
    <>
      {adding.progress && adding.progress.total > 1 ? (
        <OperationProgress
          label={<FormattedMessage {...messages.adding} />}
          {...adding.progress}
          onStop={adding.onStop}
          isStopping={adding.isStopping}
        />
      ) : null}
      {adding.files.map(({ file, progress: sent }, index) => (
        <FileRow key={`${index}:${file.name}`} file={file} progress={sent} />
      ))}
    </>
  ) : null;
  if (files.length === 0) {
    return progress || addFailure.notice ? (
      <Rows spacing="1u">
        {addButton}
        {progress}
        {addFailure.notice}
      </Rows>
    ) : (
      addButton
    );
  }

  return (
    <Section
      title={<FormattedMessage {...messages.title} />}
      description={
        <FormattedMessage
          {...(files.some(({ opens }) => opens === null)
            ? messages.descriptionForReaders
            : messages.description)}
        />
      }
      actions={
        <Row spacing="1u" alignY="center" width="auto">
          {done.markAt()}
          {addButton}
        </Row>
      }
    >
      <Rows spacing="1u">
        {progress}
        {addFailure.notice}
        {files.map((file) => (
          <Rows key={file.id} spacing="0.5u">
            <FileRow
              file={{ name: file.filename, size: file.byteSize }}
              detail={<FileDetail file={file} />}
              disabled={remove.isPending}
              onRemove={file.canRemove ? () => setRemoving(file) : undefined}
            >
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                pending={download.isPending && download.input?.id === file.id}
                aria-label={intl.formatMessage(messages.download, { name: file.filename })}
                onClick={() => {
                  setLastDownloadId(file.id);
                  download.start(file);
                }}
              >
                <DownloadSimpleIcon />
              </Button>
            </FileRow>
            {lastDownloadId === file.id ? downloadFailure.notice : null}
          </Rows>
        ))}
      </Rows>
      <DeleteDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          setRemoveError(null);
        }}
        title={<FormattedMessage {...messages.removeTitle} values={{ name: removing?.filename }} />}
        description={<FormattedMessage {...messages.removeDescription} />}
        confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
        pending={remove.isPending}
        failure={
          removeError ? (
            <FailureNotice
              title={intl.formatMessage(messages.removeFailed, { name: removing?.filename })}
              reason={removeError instanceof Error ? removeError.message : undefined}
            />
          ) : null
        }
        onConfirm={() => {
          if (removing) remove.start(removing);
        }}
      />
    </Section>
  );
}

function FileDetail({ file }: { file: JobReferenceFile }) {
  const intl = useIntl();
  const size = fileKindAndSize(intl, { name: file.filename, size: file.byteSize });
  return (
    <Rows spacing="0.25u">
      <Text tagName="span" size="inherit" tone="inherit">
        {file.addedBy ? (
          <FormattedMessage
            {...messages.addedBy}
            values={{ size, name: <AddedBy person={file.addedBy} /> }}
          />
        ) : (
          size
        )}
      </Text>
      {file.opens ? (
        <Box>
          <JobReferenceFileOpens filename={file.filename} opens={file.opens} />
        </Box>
      ) : null}
    </Rows>
  );
}

function AddedBy({ person }: { person: NonNullable<JobReferenceFile["addedBy"]> }) {
  return (
    <Box tagName="span" display="inline-flex" spacing="0.5u" alignY="center">
      <PersonAvatar {...person} size="xs" />
      {person.name}
    </Box>
  );
}
