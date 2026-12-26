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
  createLanguageGroupBodySchema,
  languageGroupIdParamSchema,
  updateLanguageGroupBodySchema,
} from "@/api/routes/language-group/language-group.schema";
import {
  listVisualWorkflowBatchesQuerySchema,
  visualWorkflowBatchParamSchema,
  visualWorkflowBatchTriggerDataQuerySchema,
} from "@/api/routes/visual-workflow-batches/visual-workflow-batches.schema";
import { scopePreviewBodySchema } from "@/api/routes/visual-workflow-scope/visual-workflow-scope.schema";
import {
  visualWorkflowIdParamSchema,
  visualWorkflowRunIdParamSchema,
  workflowCredentialSchema,
  workflowRetrySchema,
} from "@/api/routes/visual-workflow/visual-workflow.schema";
import { isErr } from "@/lib/primitives/result/results";
import { fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import {
  listProjectBatches,
  readBatchTriggerData,
} from "@/lib/visual-workflows/dispatch/past-batches";
import { visualWorkflowTestSetupSchema } from "@/lib/visual-workflows/editor/visual-workflow-test-data";
import {
  createLanguageGroup,
  deleteLanguageGroup,
  listLanguageGroups,
  updateLanguageGroup,
  type LanguageGroupError,
} from "@/lib/visual-workflows/language-groups";
import { previewWorkScope } from "@/lib/visual-workflows/runtime/scope-preview";
import {
  encryptVisualWorkflowTestSetup,
  getVisualWorkflowTestSetup,
} from "@/lib/visual-workflows/visual-workflow-test-setup";
import {
  createWorkflowCredential,
  listWorkflowCredentials,
} from "@/lib/visual-workflows/workflow-credentials";
import {
  requestWorkflowCancellation,
  retryWorkflowRun,
} from "@/lib/visual-workflows/workflow-recovery";

const testSetupPayloadSchema = z.object({
  testSetup: visualWorkflowTestSetupSchema,
  nodeIds: z.array(z.string()),
});

type WorkflowAction = (
  organizationId: string,
  payload: Record<string, unknown>,
) => Promise<ActionResult>;

const NOT_FOUND_MESSAGES = {
  project_not_found: "Project not found",
  visual_workflow_not_found: "Visual workflow not found",
  batch_not_found: "This sync or upload is no longer there",
};

function invalid(code: string, message: string, error?: z.ZodError): ActionResult {
  return fail(400, code, message, error ? { ...z.flattenError(error) } : undefined);
}

function groupFailure(error: LanguageGroupError): ActionResult {
  const status =
    error.code === "language_group_not_found"
      ? 404
      : error.code === "language_group_name_taken"
        ? 409
        : 400;
  return fail(status, error.code, error.message);
}

/**
 * What the workflow editor of Iris reads and does besides the workflow itself. go-svc has checked
 * that the person manages the workspace's automations, which also opens every project to them.
 */
export const irisWorkflowActions: Record<string, WorkflowAction> = {
  visual_workflow_credentials: async (organizationId) =>
    ok({ credentials: await listWorkflowCredentials(organizationId) }),

  visual_workflow_credential_create: async (organizationId, payload) => {
    const parsed = workflowCredentialSchema.safeParse(payload.body);
    // No details: they could repeat a part of the secret.
    if (!parsed.success)
      return invalid("invalid_credential", "Give the credential a name and a value.");
    const { name, value } = parsed.data;
    return ok({ credential: await createWorkflowCredential(organizationId, name, value) }, 201);
  },

  visual_workflow_test_setup: async (organizationId, payload) => {
    const parsed = visualWorkflowIdParamSchema.safeParse(payload);
    if (!parsed.success) return invalid("invalid_visual_workflow_id", "Workflow is required");
    return ok({ testSetup: await getVisualWorkflowTestSetup({ organizationId, ...parsed.data }) });
  },

  /** go-svc stores the answer together with the draft, under one revision check. */
  visual_workflow_test_setup_encrypt: async (_organizationId, payload) => {
    const parsed = testSetupPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      const tooLarge = parsed.error.issues.find(({ code }) => code === "custom");
      return invalid("invalid_test_setup", tooLarge?.message ?? "Test data is invalid.");
    }
    const { testSetup, nodeIds } = parsed.data;
    return ok({ encryptedTestSetup: encryptVisualWorkflowTestSetup(testSetup, nodeIds) });
  },

  visual_workflow_run_cancel: async (organizationId, payload) => {
    const parsed = visualWorkflowRunIdParamSchema.safeParse(payload);
    if (!parsed.success) return invalid("invalid_visual_workflow_run_id", "Run is required");
    const run = await requestWorkflowCancellation({ organizationId, ...parsed.data });
    return run
      ? ok({ run }, 202)
      : fail(404, "visual_workflow_run_not_found", "Visual workflow run not found");
  },

  visual_workflow_run_retry: async (organizationId, payload) => {
    const params = visualWorkflowRunIdParamSchema.safeParse(payload);
    if (!params.success) return invalid("invalid_visual_workflow_run_id", "Run is required");
    if (!workflowRetrySchema.safeParse(payload.body).success) {
      return invalid(
        "retry_acknowledgement_required",
        "Confirm that steps which already ran may run again.",
      );
    }
    const run = await retryWorkflowRun({ organizationId, ...params.data });
    return run
      ? ok({ run }, 202)
      : fail(400, "run_not_retryable", "Only a run that failed or needs attention can be retried.");
  },

  visual_workflow_batches: async (organizationId, payload) => {
    const parsed = listVisualWorkflowBatchesQuerySchema.safeParse(payload);
    if (!parsed.success)
      return invalid("invalid_query_params", "Project is required", parsed.error);
    const batches = await listProjectBatches({ organizationId, ...parsed.data });
    return isErr(batches)
      ? fail(404, batches.error.code, NOT_FOUND_MESSAGES[batches.error.code])
      : ok({ batches: batches.value });
  },

  visual_workflow_batch_trigger_data: async (organizationId, payload) => {
    const batch = visualWorkflowBatchParamSchema.safeParse(payload);
    if (!batch.success) return invalid("invalid_batch_id", "Sync or upload is required");
    const query = visualWorkflowBatchTriggerDataQuerySchema.safeParse(payload);
    if (!query.success) return invalid("invalid_query_params", "Project is required", query.error);
    const triggerData = await readBatchTriggerData({
      organizationId,
      ...batch.data,
      ...query.data,
    });
    return isErr(triggerData)
      ? fail(404, triggerData.error.code, NOT_FOUND_MESSAGES[triggerData.error.code])
      : ok({ triggerData: triggerData.value });
  },

  visual_workflow_scope_preview: async (organizationId, payload) => {
    const parsed = scopePreviewBodySchema.safeParse(payload.body);
    if (!parsed.success) {
      return invalid(
        "invalid_scope_preview_payload",
        "Scope preview payload is invalid.",
        parsed.error,
      );
    }
    const preview = await previewWorkScope({ organizationId, ...parsed.data });
    return isErr(preview)
      ? fail(
          preview.error.code === "project_not_found" ? 404 : 400,
          preview.error.code,
          preview.error.message,
        )
      : ok({ preview: preview.value });
  },

  language_groups: async (organizationId) =>
    ok({ languageGroups: await listLanguageGroups(organizationId) }),

  language_group_create: async (organizationId, payload) => {
    const parsed = createLanguageGroupBodySchema.safeParse(payload.body);
    if (!parsed.success) {
      return invalid(
        "invalid_language_group_payload",
        "Language group payload is invalid.",
        parsed.error,
      );
    }
    const group = await createLanguageGroup(organizationId, parsed.data);
    return isErr(group) ? groupFailure(group.error) : ok({ languageGroup: group.value }, 201);
  },

  language_group_update: async (organizationId, payload) => {
    const params = languageGroupIdParamSchema.safeParse(payload);
    if (!params.success) return invalid("invalid_language_group_id", "Language group is required");
    const parsed = updateLanguageGroupBodySchema.safeParse(payload.body);
    if (!parsed.success) {
      return invalid(
        "invalid_language_group_payload",
        "Language group payload is invalid.",
        parsed.error,
      );
    }
    const group = await updateLanguageGroup(organizationId, params.data.groupId, parsed.data);
    return isErr(group) ? groupFailure(group.error) : ok({ languageGroup: group.value });
  },

  language_group_delete: async (organizationId, payload) => {
    const params = languageGroupIdParamSchema.safeParse(payload);
    if (!params.success) return invalid("invalid_language_group_id", "Language group is required");
    const deleted = await deleteLanguageGroup(organizationId, params.data.groupId);
    return isErr(deleted) ? groupFailure(deleted.error) : ok({ deleted: true });
  },
};
