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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import type { GoSvcJobReferenceFile } from "@/lib/go-svc/go-svc-job-api";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { fetchJobReferenceFile, jobReferenceFilesQueryKey } from "@/lib/go-svc/job-reference-files";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JobReferenceFiles } from "@/packages/jobs/attaching-files/job-reference-files";
import { jobReferenceFilesMessages as messages } from "@/packages/jobs/attaching-files/job-reference-files.messages";

import { useAddReferenceFiles } from "./use-add-reference-files";

/**
 * `JobReferenceFiles` for a job, which loads and saves them. Anyone who may open the job's page
 * downloads them, a vendor included.
 */
export function WorkspaceJobReferenceFiles({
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
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const filesQuery = useQuery({
    queryKey: jobReferenceFilesQueryKey(organizationSlug, jobId),
    queryFn: async () => (await goSvcClient.job.listReferenceFiles(organizationSlug, jobId)).files,
  });
  const addFiles = useAddReferenceFiles(organizationSlug, projectId);

  const download = async (file: GoSvcJobReferenceFile) => {
    const blob = await fetchJobReferenceFile(goSvcClient, organizationSlug, jobId, file);
    saveGoSvcDownload({ blob, filename: file.filename }, file.filename);
  };

  const remove = async (file: GoSvcJobReferenceFile) => {
    try {
      await withGoSvcErrorReason(
        goSvcClient.job.removeReferenceFile(organizationSlug, jobId, file.id),
      );
    } finally {
      // The other steps of the job show the same files.
      void queryClient.invalidateQueries({ queryKey: ["job-reference-files", organizationSlug] });
    }
  };

  if (filesQuery.isPending) return null;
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

  return (
    <JobReferenceFiles
      files={filesQuery.data}
      canAdd={canAdd}
      adding={
        addFiles.files.length > 0
          ? {
              files: addFiles.files,
              progress: addFiles.progress,
              isStopping: addFiles.isStopping,
              onStop: addFiles.stop,
            }
          : null
      }
      onAdd={(files) => addFiles.add(files, [jobId])}
      onDownload={download}
      onRemove={remove}
    />
  );
}
