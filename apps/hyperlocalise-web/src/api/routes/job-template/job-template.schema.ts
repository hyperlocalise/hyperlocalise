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

import {
  jobTemplateApplyAssignmentSchema,
  jobTemplateApplyBodySchema,
} from "@/lib/projects/job-templates/job-template-types";

export const jobTemplateIdParamSchema = z.object({ templateId: z.uuid() });

export const jobTemplateIdempotencyKeySchema = z.string().trim().min(1).max(255);

/**
 * The apply body for `POST /api/v1/job-templates/{templateId}/apply`: the app's, but strict, so a
 * field the API does not know is refused instead of dropped.
 */
export const publicJobTemplateApplyBodySchema = jobTemplateApplyBodySchema
  .extend({
    steps: z
      .record(z.string(), z.object({ assignment: jobTemplateApplyAssignmentSchema }).strict())
      .optional(),
  })
  .strict();
