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
import { useState } from "react";
import { useIntl } from "react-intl";

import { useBulkRun } from "@/hooks/use-bulk-run";
import { useFileProgress } from "@/hooks/use-file-progress";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { jobReferenceFilesMessages as messages } from "@/packages/jobs/attaching-files/job-reference-files.messages";
import { uploadJobReferenceFile } from "./job-reference-files-upload";

/**
 * Uploads files and puts each on the jobs, one at a time so they stay in the order they were
 * picked in. A file that fails doesn't stop the rest.
 */
export function useAddReferenceFiles(organizationSlug: string, projectId: string) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const bulk = useBulkRun<"add">();
  const sending = useFileProgress<File>();
  const [adding, setAdding] = useState<readonly File[]>([]);

  const add = async (files: File[], jobIds: readonly string[]) => {
    sending.clear();
    setAdding(files);
    const result = await bulk.run("add", {
      items: files,
      run: async ([file]) => {
        await sending.track(file, async (onSent) => {
          const uploadId = await uploadJobReferenceFile(client, intl, {
            organizationSlug,
            projectId,
            file,
            onSent,
          });
          await client.job
            .addReferenceFile(organizationSlug, projectId, { uploadId, jobIds })
            .catch((error: unknown) => {
              throw new Error(
                goSvcErrorMessage(
                  error,
                  intl.formatMessage(messages.addFailed, { name: file.name }),
                ),
                { cause: error },
              );
            });
        });
      },
    });
    // Every step of a job shows the same files.
    await queryClient.invalidateQueries({ queryKey: ["job-reference-files", organizationSlug] });
    setAdding([]);
    return result;
  };

  return {
    ...bulk,
    add,
    /** The files on their way. They stay until the job's own list has them. */
    files: adding.map((file) => ({
      file,
      progress: sending.progress.get(file) ?? { state: "waiting" as const },
    })),
  };
}
