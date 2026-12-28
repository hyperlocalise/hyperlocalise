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
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { apiClient } from "@/lib/api-client-instance";
import {
  PastSyncPicker,
  type PastSyncBatch,
} from "@/packages/workflows/testing-steps/past-sync-picker";

async function listBatches(
  organizationSlug: string,
  projectId: string,
  signal: AbortSignal,
): Promise<PastSyncBatch[]> {
  const response = await apiClient.api.orgs[":organizationSlug"]["visual-workflow-batches"].$get(
    { param: { organizationSlug }, query: { projectId } },
    { init: { signal } },
  );
  if (response.status !== 200) throw new Error("past_syncs_unavailable");
  return (await response.json()).batches;
}

async function readTriggerData(input: {
  organizationSlug: string;
  projectId: string;
  batchId: string;
  visualWorkflowId?: string;
}): Promise<Record<string, unknown>> {
  const response = await apiClient.api.orgs[":organizationSlug"]["visual-workflow-batches"][
    ":batchId"
  ]["trigger-data"].$get({
    param: { organizationSlug: input.organizationSlug, batchId: input.batchId },
    query: {
      projectId: input.projectId,
      ...(input.visualWorkflowId ? { workflowId: input.visualWorkflowId } : {}),
    },
  });
  if (response.status !== 200) throw new Error("past_sync_unavailable");
  return (await response.json()).triggerData as Record<string, unknown>;
}

/** Loads a project's past syncs and uploads, to try a Source upload trigger with one of them. */
export function WorkspacePastSyncPicker({
  organizationSlug,
  projectId,
  visualWorkflowId,
  onLoad,
}: {
  organizationSlug: string;
  /** The project whose syncs and uploads are listed; none asks for one. */
  projectId?: string;
  /** The saved workflow, whose trigger settings leave out the files a real run would leave out. */
  visualWorkflowId?: string;
  onLoad: (triggerData: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(false);
  const batches = useQuery({
    queryKey: ["visual-workflow-batches", organizationSlug, projectId],
    enabled: open && Boolean(projectId),
    queryFn: ({ signal }) => listBatches(organizationSlug, projectId!, signal),
  });

  return (
    <PastSyncPicker
      open={open}
      onOpenChange={setOpen}
      hasProject={Boolean(projectId)}
      batches={batches.data}
      loadFailed={batches.isError}
      onLoadBatch={(batchId) =>
        readTriggerData({ organizationSlug, projectId: projectId!, batchId, visualWorkflowId })
      }
      onLoad={onLoad}
    />
  );
}
