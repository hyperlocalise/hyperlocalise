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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FilePickerButton, fileKindAndSize, FileRow } from "@/components/ui/file-drop-area";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Section } from "@/components/ui/section";
import { Row } from "@/components/ui/layout/row";
import { OperationProgress } from "@/components/ui/operation-progress";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GoSvcJobReferenceFile } from "@/lib/go-svc/go-svc-job-api";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";
import {
  JOB_REFERENCE_FILE_MAX_BYTES,
  JOB_REFERENCE_FILES_MAX,
  jobReferenceFilesQueryKey,
} from "./job-reference-files-upload";
import { addReferenceFilesProblem, useAddReferenceFiles } from "./use-add-reference-files";

/**
 * The files that go with a job for people to read, such as a brief. Anyone who may open the job's
 * page downloads them, a vendor included. Hidden when there are none and the person can't add any.
 */
export function JobReferenceFiles({
  organizationSlug,
  projectId,
  jobId,
  canAdd,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  canAdd: boolean;
}) {
  const intl = useIntl();
  const downloadFailure = useFailureNotice();
  const addFailure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [removing, setRemoving] = useState<GoSvcJobReferenceFile | null>(null);
  const queryKey = jobReferenceFilesQueryKey(organizationSlug, jobId);

  const filesQuery = useQuery({
    queryKey,
    queryFn: async () => (await goSvcClient.job.listReferenceFiles(organizationSlug, jobId)).files,
  });
  const addFiles = useAddReferenceFiles(organizationSlug, projectId);
  const add = async (picked: File[]) => {
    addFailure.clear();
    const result = await addFiles.add(picked, [jobId]);
    if (result.failed.length > 0) {
      addFailure.show(addReferenceFilesProblem(intl, result), undefined, {
        label: intl.formatMessage(operationProgressMessages.retryFailed),
        onClick: () => void add(result.failed),
      });
    } else if (result.succeeded.length > 0) {
      done.show(intl.formatMessage(doneMarkMessages.added));
    }
  };

  const download = useMutation({
    onMutate: downloadFailure.clear,
    mutationFn: async (file: GoSvcJobReferenceFile) => {
      const link = await goSvcClient.job.referenceFileDownloadUrl(organizationSlug, jobId, file.id);
      const response = await fetch(link.url);
      if (!response.ok) throw new Error(`Download failed with status ${response.status}`);
      saveGoSvcDownload({ blob: await response.blob(), filename: file.filename }, file.filename);
    },
    onError: (_, file) =>
      downloadFailure.show(intl.formatMessage(messages.downloadFailed, { name: file.filename })),
  });

  const remove = useMutation({
    mutationFn: (file: GoSvcJobReferenceFile) =>
      goSvcClient.job.removeReferenceFile(organizationSlug, jobId, file.id),
    onSuccess: () => setRemoving(null),
    onSettled: async () => {
      // The other steps of the job show the same files.
      await queryClient.invalidateQueries({
        queryKey: ["job-reference-files", organizationSlug],
      });
    },
  });

  if (filesQuery.isPending) return null;

  const files = filesQuery.data ?? [];
  const room = JOB_REFERENCE_FILES_MAX - files.length;
  const addButton =
    canAdd && filesQuery.isSuccess && room > 0 ? (
      <FilePickerButton
        variant={files.length === 0 ? "ghost" : "outline"}
        multiple
        maxFiles={room}
        maxSize={JOB_REFERENCE_FILE_MAX_BYTES}
        disabled={addFiles.isRunning}
        onFiles={(picked) => void add(picked)}
      >
        <PaperclipIcon data-icon="inline-start" />
        <FormattedMessage {...messages.add} />
      </FilePickerButton>
    ) : null;

  if (filesQuery.isError) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadFailed} />}
        retrying={filesQuery.isFetching}
        onRetry={() => void filesQuery.refetch()}
      />
    );
  }
  const progress = addFiles.progress ? (
    <OperationProgress
      label={<FormattedMessage {...messages.adding} />}
      {...addFiles.progress}
      onStop={addFiles.progress.total > 1 ? addFiles.stop : undefined}
      isStopping={addFiles.isStopping}
    />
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
      description={<FormattedMessage {...messages.description} />}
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
              detail={
                file.addedBy ? (
                  <FormattedMessage
                    {...messages.addedBy}
                    values={{
                      size: fileKindAndSize(intl, {
                        name: file.filename,
                        size: file.byteSize,
                      }),
                      name: <AddedBy person={file.addedBy} />,
                    }}
                  />
                ) : undefined
              }
              disabled={remove.isPending}
              onRemove={file.canRemove ? () => setRemoving(file) : undefined}
            >
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                pending={download.isPending && download.variables.id === file.id}
                aria-label={intl.formatMessage(messages.download, { name: file.filename })}
                onClick={() => download.mutate(file)}
              >
                <DownloadSimpleIcon />
              </Button>
            </FileRow>
            {download.variables?.id === file.id ? downloadFailure.notice : null}
          </Rows>
        ))}
      </Rows>
      <DeleteDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          remove.reset();
        }}
        title={<FormattedMessage {...messages.removeTitle} values={{ name: removing?.filename }} />}
        description={<FormattedMessage {...messages.removeDescription} />}
        confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
        pending={remove.isPending}
        failure={
          remove.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.removeFailed, { name: removing?.filename })}
              reason={goSvcErrorMessage(remove.error, "")}
            />
          ) : null
        }
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
      />
    </Section>
  );
}

function AddedBy({ person }: { person: NonNullable<GoSvcJobReferenceFile["addedBy"]> }) {
  return (
    <Box tagName="span" display="inline-flex" spacing="0.5u" alignY="center">
      <PersonAvatar {...person} size="xs" />
      {person.name}
    </Box>
  );
}
