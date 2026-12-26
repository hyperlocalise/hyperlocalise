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

import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/projects/jobs/job-description-limits";
import { JobManagerNote } from "@/packages/jobs/editing-jobs/job-manager-note";
import { jobManagerNoteMessages as messages } from "@/packages/jobs/editing-jobs/job-manager-note.messages";

/** `JobManagerNote` for a job, which loads and saves it. Render it for managers only. */
export function WorkspaceJobManagerNote({
  organizationSlug,
  jobId,
}: {
  organizationSlug: string;
  jobId: string;
}) {
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = ["job-manager-note", organizationSlug, jobId] as const;
  const noteQuery = useQuery({
    queryKey,
    queryFn: async () => (await goSvcClient.job.managerNote(organizationSlug, jobId)).note,
  });

  const save = async (text: string, baseVersion: number) => {
    try {
      const { note } = await goSvcClient.job.saveManagerNote(organizationSlug, jobId, {
        text,
        baseVersion,
      });
      // A load that started before the save must not bring the old text back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, note);
      return "saved" as const;
    } catch (error) {
      if (error instanceof GoSvcClientError && error.code === "manager_note_changed") {
        await queryClient.refetchQueries({ queryKey }, { throwOnError: true });
        return "changed" as const;
      }
      throw error;
    }
  };

  if (noteQuery.isPending) return null;
  if (!noteQuery.data) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadFailed} />}
        retrying={noteQuery.isFetching}
        onRetry={() => void noteQuery.refetch()}
      />
    );
  }

  return (
    // It comes a moment after the rest of the page.
    <Box entrance="fade">
      <JobManagerNote
        note={noteQuery.data}
        maxLength={JOB_DESCRIPTION_MAX_LENGTH}
        onSave={(text, baseVersion) => withGoSvcErrorReason(save(text, baseVersion))}
      />
    </Box>
  );
}
