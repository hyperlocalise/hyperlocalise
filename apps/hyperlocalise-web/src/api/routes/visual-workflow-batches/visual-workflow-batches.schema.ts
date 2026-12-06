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
import { z } from "zod";

import { projectIdSchema } from "@/lib/projects/identity/project-id";

export const listVisualWorkflowBatchesQuerySchema = z.object({
  projectId: projectIdSchema,
});

export const visualWorkflowBatchParamSchema = z.object({
  /** A sync's or upload's run id, or the id of a version stored without one. */
  batchId: z.string().trim().min(1).max(256),
});

export const visualWorkflowBatchTriggerDataQuerySchema = z.object({
  projectId: projectIdSchema,
  /** Apply this workflow's Source upload settings (paths, new files only, unchanged files). */
  workflowId: z.string().uuid().optional(),
});
