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

export const maxPublicUploadBytes = 25 * 1024 * 1024;

export const uploadBodySchema = z.object({
  projectId: projectIdSchema,
  sourcePath: z.string().trim().min(1).max(2048),
  sourceHash: z.string().trim().min(1).max(256).optional(),
  commitSha: z.string().trim().min(1).max(256).optional(),
  workflowRunId: z.string().trim().min(1).max(256).optional(),
  sourceLocale: z.string().trim().min(1).max(32).optional(),
  format: z.string().trim().min(1).max(64).optional(),
  branch: z.string().trim().min(1).max(256).optional(),
  keepApproved: z.enum(["true", "false"]).optional(),
  deleteMissingKeys: z.enum(["true", "false"]).optional(),
});

export const fileParamsSchema = z.object({
  fileId: z.string().trim().min(1).max(128),
});

export type UploadBody = z.infer<typeof uploadBodySchema>;
export type FileParams = z.infer<typeof fileParamsSchema>;
