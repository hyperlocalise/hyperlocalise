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
import { type IntlShape, useIntl } from "react-intl";

import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { BulkResult } from "@/lib/primitives/run-bulk/run-bulk";

import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";
import { uploadJobReferenceFile } from "./job-reference-files-upload";

/** What to say when some files were not added: why, for a single one, and otherwise how many. */
export function addReferenceFilesProblem(intl: IntlShape, result: BulkResult<File>) {
  const { succeeded, failed, skipped, firstError } = result;
  if (succeeded.length > 0) {
    const total = succeeded.length + failed.length + skipped.length;
    return intl.formatMessage(messages.addedSome, { succeeded: succeeded.length, total });
  }
  return failed.length === 1 && firstError instanceof Error
    ? firstError.message
    : intl.formatMessage(messages.addedNone, { count: failed.length });
}

/**
 * Uploads files and puts each on the jobs, one at a time so they stay in the order they were
 * picked in. A file that fails doesn't stop the rest.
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
    return result;
  };

  return { ...bulk, add };
}
