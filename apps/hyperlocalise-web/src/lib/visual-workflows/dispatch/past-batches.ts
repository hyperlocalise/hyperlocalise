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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import { getVisualWorkflowById } from "../visual-workflows";
import {
  listRecentSourceUploadBatches,
  readSourceBatchTriggerData,
  type SourceUploadBatchSummary,
} from "./source-batch";
import type { SourceUploadTriggerPayload } from "./source-upload-payload";
import { getVisualWorkflowTriggerNode } from "./trigger-matching";

async function projectExists(organizationId: string, projectId: string): Promise<boolean> {
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(eq(schema.projects.organizationId, organizationId), eq(schema.projects.id, projectId)),
    )
    .limit(1);
  return Boolean(project);
}

/** A project's recent syncs and uploads, for trying a workflow against one of them. */
export async function listProjectBatches(input: {
  organizationId: string;
  projectId: string;
}): Promise<Result<SourceUploadBatchSummary[], { code: "project_not_found" }>> {
  if (!(await projectExists(input.organizationId, input.projectId))) {
    return err({ code: "project_not_found" });
  }
  return ok(await listRecentSourceUploadBatches(input));
}

/** What a run for one batch starts with, with the source upload settings of a workflow if named. */
export async function readBatchTriggerData(input: {
  organizationId: string;
  projectId: string;
  batchId: string;
  workflowId?: string;
}): Promise<
  Result<SourceUploadTriggerPayload, { code: "visual_workflow_not_found" | "batch_not_found" }>
> {
  const { organizationId, projectId, batchId, workflowId } = input;
  let trigger: Parameters<typeof readSourceBatchTriggerData>[0]["trigger"];
  if (workflowId) {
    const workflow = await getVisualWorkflowById({ organizationId, visualWorkflowId: workflowId });
    if (!workflow) return err({ code: "visual_workflow_not_found" });
    // The workflow as it is being edited, since this is for trying it out.
    const config = getVisualWorkflowTriggerNode(workflow.definition)?.config;
    if (config?.kind === "trigger.source_upload") trigger = config;
  }
  const triggerData = await readSourceBatchTriggerData({
    organizationId,
    projectId,
    batchId,
    trigger,
  });
  return triggerData ? ok(triggerData) : err({ code: "batch_not_found" });
}
