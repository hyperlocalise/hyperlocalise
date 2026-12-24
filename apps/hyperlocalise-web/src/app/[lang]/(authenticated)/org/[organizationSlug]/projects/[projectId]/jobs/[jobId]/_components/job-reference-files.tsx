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
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FilePickerButton, FileRow } from "@/components/ui/file-drop-area";
import { formatFileSize } from "@/components/ui/format-file-size";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GoSvcJobReferenceFile } from "@/lib/go-svc/go-svc-job-api";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";
import {
  JOB_REFERENCE_FILE_MAX_BYTES,
  JOB_REFERENCE_FILES_MAX,
  jobReferenceFilesQueryKey,
  uploadJobReferenceFile,
} from "./job-reference-files-upload";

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
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [removing, setRemoving] = useState<GoSvcJobReferenceFile | null>(null);
  const queryKey = jobReferenceFilesQueryKey(organizationSlug, jobId);

  const filesQuery = useQuery({
    queryKey,
    queryFn: async () => (await goSvcClient.job.listReferenceFiles(organizationSlug, jobId)).files,
  });
  // The other steps of the job show the same files.
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["job-reference-files", organizationSlug] });

  const addFiles = useMutation({
    mutationFn: async (files: File[]) => {
      // One at a time, so that the files stay in the order they were picked in.
      for (const file of files) {
        const uploadId = await uploadJobReferenceFile(goSvcClient, intl, {
          organizationSlug,
          projectId,
          file,
        });
        await goSvcClient.job
          .addReferenceFile(organizationSlug, projectId, { uploadId, jobIds: [jobId] })
          .catch((error: unknown) => {
            throw new Error(
              goSvcErrorMessage(error, intl.formatMessage(messages.addFailed, { name: file.name })),
              { cause: error },
            );
          });
      }
    },
    onError: (error) => toast.error(error.message),
    onSettled: refresh,
  });

  const download = useMutation({
    mutationFn: async (file: GoSvcJobReferenceFile) => {
      const link = await goSvcClient.job.referenceFileDownloadUrl(organizationSlug, jobId, file.id);
      const response = await fetch(link.url);
      if (!response.ok) throw new Error(`Download failed with status ${response.status}`);
      saveGoSvcDownload({ blob: await response.blob(), filename: file.filename }, file.filename);
    },
    onError: (_, file) =>
      toast.error(intl.formatMessage(messages.downloadFailed, { name: file.filename })),
  });

  const remove = useMutation({
    mutationFn: (file: GoSvcJobReferenceFile) =>
      goSvcClient.job.removeReferenceFile(organizationSlug, jobId, file.id),
    onError: (error, file) =>
      toast.error(
        goSvcErrorMessage(
          error,
          intl.formatMessage(messages.removeFailed, { name: file.filename }),
        ),
      ),
    onSettled: async () => {
      setRemoving(null);
      await refresh();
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
        disabled={addFiles.isPending}
        onFiles={(picked) => addFiles.mutate(picked)}
      >
        <PaperclipIcon data-icon="inline-start" />
        <FormattedMessage {...(addFiles.isPending ? messages.adding : messages.add)} />
      </FilePickerButton>
    ) : null;

  if (filesQuery.isError) {
    return (
      <Text size="small" tone="critical" role="alert">
        <FormattedMessage {...messages.loadFailed} />
      </Text>
    );
  }
  if (files.length === 0) return addButton;

  return (
    <Section
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      actions={addButton}
    >
      <Rows spacing="1u">
        {files.map((file) => (
          <FileRow
            key={file.id}
            file={{ name: file.filename, size: file.byteSize }}
            detail={
              file.addedBy
                ? intl.formatMessage(messages.addedBy, {
                    size: formatFileSize(intl, file.byteSize),
                    name: file.addedBy,
                  })
                : undefined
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
        ))}
      </Rows>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={<FormattedMessage {...messages.removeTitle} values={{ name: removing?.filename }} />}
        description={<FormattedMessage {...messages.removeDescription} />}
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
      />
    </Section>
  );
}
