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
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { toastBulkResult } from "@/components/ui/bulk-result-toast";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";
import { uploadJobReferenceFile } from "./job-reference-files-upload";

/**
 * Uploads files and puts each on the jobs, one at a time so they stay in the order they were
 * picked in. A file that fails doesn't stop the rest, and the toast offers to try it again.
 */
export function useAddReferenceFiles(organizationSlug: string, projectId: string) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const bulk = useBulkRun<"add">();

  const add = async (files: File[], jobIds: readonly string[]) => {
    const result = await bulk.run("add", {
      items: files,
      run: async ([file]) => {
        const uploadId = await uploadJobReferenceFile(client, intl, {
          organizationSlug,
          projectId,
          file,
        });
        await client.job
          .addReferenceFile(organizationSlug, projectId, { uploadId, jobIds })
          .catch((error: unknown) => {
            throw new Error(
              goSvcErrorMessage(error, intl.formatMessage(messages.addFailed, { name: file.name })),
              { cause: error },
            );
          });
      },
    });
    // Every step of a job shows the same files.
    await queryClient.invalidateQueries({ queryKey: ["job-reference-files", organizationSlug] });
    const { firstError } = result;
    toastBulkResult(intl, result, {
      success: (count) => intl.formatMessage(messages.added, { count }),
      partial: ({ succeeded, total }) =>
        intl.formatMessage(messages.addedSome, { succeeded, total }),
      failure: (count) =>
        count === 1 && firstError instanceof Error
          ? firstError.message
          : intl.formatMessage(messages.addedNone, { count }),
      stopped: ({ succeeded, total }) =>
        intl.formatMessage(messages.addStopped, { succeeded, total }),
      onRetry: (failed) => void add(failed, jobIds),
    });
  };

  return { ...bulk, add };
}
