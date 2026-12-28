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

import { useUndoOperation } from "@/components/content-editor/activity-log/use-undo-operation";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { UndoJobButton } from "@/packages/jobs/following-jobs/undo-job-button";

/** What an undo of the job would do now. */
export const jobUndoQueryKey = (organizationSlug: string, projectId: string, jobId: string) => [
  "job-undo",
  organizationSlug,
  projectId,
  jobId,
];

/** The Undo of what a job wrote, for the last run on its page. */
export function useUndoJob({
  organizationSlug,
  projectId,
  jobId,
  enabled,
  undoLarge,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  enabled: boolean;
  /** The undo in the job's menu, which has no limit and asks in which languages. */
  undoLarge?: { ask: () => void; isPending: boolean };
}) {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  // Everything a job writes is one operation, also after a retry.
  const operationId = `job:${jobId}`;
  const queryKey = jobUndoQueryKey(organizationSlug, projectId, jobId);

  // A job that wrote no strings has no operation, and then there is no button.
  const operation = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      client.cat.operation(organizationSlug, projectId, operationId, { signal }),
    enabled,
    retry: false,
  });
  const undoing = useUndoOperation({
    client,
    organizationSlug,
    projectId,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ["job-events", organizationSlug, jobId] }),
      ]),
  });

  return {
    action:
      enabled && operation.data ? (
        <UndoJobButton
          job={operation.data}
          pending={undoing.isPending || undoLarge?.isPending}
          onUndo={() => undoing.undo(operationId)}
          onUndoLarge={undoLarge?.ask}
        />
      ) : null,
    notice: undoing.notice,
  };
}
