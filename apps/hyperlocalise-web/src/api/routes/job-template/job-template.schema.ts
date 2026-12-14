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

/** The HTTP status for each error the job template services return. */
export function jobTemplateErrorStatus(code: string): 400 | 404 | 409 | 429 {
  switch (code) {
    case "job_template_not_found":
    case "project_not_found":
    case "source_file_not_found":
    case "after_job_not_found":
      return 404;
    case "job_template_name_taken":
    case "job_template_revision_conflict":
    case "job_template_archived":
    case "idempotency_key_conflict":
    case "strings_in_active_task":
      return 409;
    case "organization_job_budget_exceeded":
      return 429;
    default:
      return 400;
  }
}
