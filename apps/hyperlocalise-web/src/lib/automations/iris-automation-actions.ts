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

import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { enqueueVisualWorkflowPublishedActivity } from "@/lib/activity-log/visual-workflow-events";
import { prepareManualWorkspaceAutomationRun } from "@/lib/agents/workspace-automation-dispatcher";
import {
  enqueueWorkspaceAutomationRunOnce,
  getWorkspaceAutomationById,
  getWorkspaceAutomationRunById,
  listWorkspaceAutomationRuns,
} from "@/lib/agents/workspace-automations";
import { buildWorkspaceAutomationPushSummaries } from "@/lib/agents/workspace-automation-push-summaries";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { env } from "@/lib/env";
import { buildVisualWorkflowManualIdempotencyKey } from "@/lib/visual-workflows/dispatch/idempotency";
import { buildVisualWorkflowWebhookUrl } from "@/lib/visual-workflows/dispatch/webhook-token";
import { stampEmailNodePipesUsersOnDefinition } from "@/lib/visual-workflows/stamp-email-node-pipes-users";
import { validateVisualWorkflowV3Definition } from "@/lib/visual-workflows/validation/validate-workflow-v3";
import {
  buildVisualWorkflowRunInput,
  enqueueVisualWorkflowRunOnce,
  getVisualWorkflowRunById,
} from "@/lib/visual-workflows/visual-workflow-runs";
import type { VisualWorkflowValidationError } from "@/lib/visual-workflows/visual-workflow-types";
import {
  getVisualWorkflowById,
  publishVisualWorkflow,
} from "@/lib/visual-workflows/visual-workflows";
import {
  createVisualWorkflowExecutionQueue,
  createWorkspaceAutomationExecutionQueue,
} from "@/workflows/adapters";

import {
  createVisualWorkflowRunBodySchema,
  workflowPublishSchema,
  workflowTestSchema,
  workflowWebhookUrlQuerySchema,
} from "@/api/routes/visual-workflow/visual-workflow.schema";
import { createWorkspaceAutomationRunBodySchema } from "@/api/routes/workspace-automation/workspace-automation.schema";

import { irisWorkflowActions } from "./iris-workflow-actions";

const logger = createLogger("iris-automation-actions");

const visualWorkflowRunStartSchema = z.object({
  visualWorkflowId: z.uuid(),
  runId: z.uuid(),
});

type ActionResult = { status: number; body: Record<string, unknown> };

function fail(status: number, code: string, message: string, details?: unknown): ActionResult {
  return {
    status,
    body: details === undefined ? { error: code, message } : { error: code, message, details },
  };
}

function ok(body: Record<string, unknown>, status = 200): ActionResult {
  return { status, body: { result: body } };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function visualWorkflowError(
  error: VisualWorkflowValidationError | { code: "visual_workflow_not_found" },
): ActionResult {
  if (error.code === "visual_workflow_not_found") {
    return fail(404, error.code, "Visual workflow not found");
  }
  if (error.code === "version_conflict") {
    return fail(409, error.code, error.message);
  }
  if (error.code === "invalid_graph") {
    return fail(400, error.code, "Workflow graph is invalid.", { issues: error.issues });
  }
  if (error.code === "invalid_active_trigger") {
    return fail(400, error.code, error.message);
  }
  return fail(400, error.code, error.message);
}

export async function runIrisAutomationAction(
  action: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const organizationId = asString(payload.organizationId);
  const userId = asString(payload.userId);
  if (!organizationId || !userId) {
    return fail(400, "invalid_request_body", "organization and user are required");
  }

  if (Object.hasOwn(irisWorkflowActions, action)) {
    return irisWorkflowActions[action]!(organizationId, payload);
  }

  switch (action) {
    case "workspace_automation_run_prepare":
      return prepareWorkspaceAutomationRun(organizationId, payload);
    case "workspace_automation_run_start":
      return startWorkspaceAutomationRun(organizationId, payload);
    case "workspace_automation_push_summaries":
      return workspaceAutomationPushSummaries(organizationId, payload);
    case "publish_visual_workflow":
      return publishWorkflow(organizationId, userId, payload);
    case "visual_workflow_test_prepare":
      return prepareWorkflowTest(organizationId, payload);
    case "visual_workflow_run_prepare":
      return prepareWorkflowRun(organizationId, payload);
    case "visual_workflow_run_start":
      return startVisualWorkflowRun(organizationId, payload);
    case "visual_workflow_webhook_url":
      return visualWorkflowWebhookUrl(organizationId, payload);
    default:
      return fail(400, "unknown_automation_action", "Unknown automation action");
  }
}

/** Works out a manual run for go-svc to save: its key, its input and whether it is skipped. */
async function prepareWorkspaceAutomationRun(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const automationId = asString(payload.automationId);
  const parsed = createWorkspaceAutomationRunBodySchema.safeParse({
    idempotencyKey: payload.idempotencyKey,
    ...(payload.inputSnapshot === undefined ? {} : { inputSnapshot: payload.inputSnapshot }),
  });
  if (!automationId || !parsed.success) {
    return fail(400, "invalid_workspace_automation_run", "Invalid automation run payload");
  }

  const automation = await getWorkspaceAutomationById({ automationId, organizationId });
  if (!automation) {
    return fail(404, "workspace_automation_not_found", "Automation not found");
  }
  if (automation.status === "archived") {
    return fail(400, "workspace_automation_archived", "Archived automations cannot be run.");
  }

  const prepared = prepareManualWorkspaceAutomationRun({
    automation,
    idempotencyKey: parsed.data.idempotencyKey,
    inputSnapshot: parsed.data.inputSnapshot,
  });
  if (!prepared) {
    return fail(
      400,
      "manual_run_not_supported",
      "Manual runs require at least one enabled workflow or notification tool.",
    );
  }
  return ok(prepared);
}

/** Starts the workflow of a run go-svc saved, once. */
async function startWorkspaceAutomationRun(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const runId = z.uuid().safeParse(payload.runId);
  if (!runId.success) {
    return fail(400, "invalid_request_body", "run is required");
  }
  const run = await getWorkspaceAutomationRunById({ runId: runId.data, organizationId });
  if (!run) {
    return fail(404, "workspace_automation_run_not_found", "Automation run not found");
  }
  if (run.status !== "queued") {
    return ok({ started: false });
  }
  let notStarted = false;
  try {
    const started = await enqueueWorkspaceAutomationRunOnce({
      runId: run.id,
      organizationId,
      enqueue: async () => {
        try {
          await createWorkspaceAutomationExecutionQueue().enqueue({
            workspaceAutomationRunId: run.id,
            organizationId,
          });
        } catch (error) {
          notStarted = true;
          throw error;
        }
      },
    });
    if (started) {
      serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.automationRunStarted, {
        status: "queued",
        source: run.triggerSource,
      });
    }
    return ok({ started });
  } catch (error) {
    // Only a refused start may be answered as not started: go-svc then marks the run failed.
    if (!notStarted) throw error;
    logger.error(
      { runId: run.id, organizationId, err: serializeErrorForLog(error) },
      "workspace automation run not started",
    );
    return fail(503, "workflow_queue_unavailable", "The automation queue is unavailable");
  }
}

async function workspaceAutomationPushSummaries(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const automationId = asString(payload.automationId);
  if (!automationId) {
    return fail(400, "invalid_workspace_automation", "Automation id is required");
  }
  const includePushArticles =
    payload.includePushArticles === true ||
    payload.includePushArticles === "true" ||
    payload.includePushArticles === "1";
  const automation = await getWorkspaceAutomationById({ automationId, organizationId });
  if (!automation) {
    return fail(404, "workspace_automation_not_found", "Automation not found");
  }
  const recentRuns = await listWorkspaceAutomationRuns({
    automationId: automation.id,
    organizationId,
    limit: 10,
  });
  const summaries = await buildWorkspaceAutomationPushSummaries({
    organizationId,
    automation,
    recentRuns,
    includePushArticles,
  });
  return ok(summaries);
}

async function publishWorkflow(
  organizationId: string,
  userId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const visualWorkflowId = asString(payload.visualWorkflowId);
  const parsed = workflowPublishSchema.safeParse({
    expectedRevision: payload.expectedRevision,
  });
  if (!visualWorkflowId || !parsed.success) {
    return fail(400, "invalid_publish_payload", "Invalid publish payload");
  }

  const result = await publishVisualWorkflow({
    organizationId,
    visualWorkflowId,
    expectedRevision: parsed.data.expectedRevision,
  });
  if (isErr(result)) {
    return visualWorkflowError(result.error);
  }

  await enqueueVisualWorkflowPublishedActivity({
    ...sessionActivityActor(userId),
    name: result.value.name,
    organizationId,
    publishedVersion: result.value.publishedVersion ?? result.value.definitionVersion,
    visualWorkflowId: result.value.id,
  });
  return ok({ visualWorkflow: result.value });
}

/** Checks an unpublished graph and works out its test run for go-svc to save. */
async function prepareWorkflowTest(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const visualWorkflowId = asString(payload.visualWorkflowId);
  const parsed = workflowTestSchema.safeParse({
    idempotencyKey: payload.idempotencyKey,
    definition: payload.definition,
    mode: payload.mode,
    inputSnapshot: payload.inputSnapshot,
    mockOutputs: payload.mockOutputs,
    realNodeIds: payload.realNodeIds,
    mockFailures: payload.mockFailures,
  });
  if (!visualWorkflowId || !parsed.success) {
    return fail(400, "invalid_test_payload", "Invalid test payload");
  }

  const workflow = await getVisualWorkflowById({ organizationId, visualWorkflowId });
  if (!workflow || workflow.status === "archived") {
    return fail(404, "visual_workflow_not_found", "Visual workflow not found");
  }

  const definition = stampEmailNodePipesUsersOnDefinition({
    definition: parsed.data.definition,
    previousDefinition: workflow.definition,
    actorWorkosUserId: asString(payload.workosUserId) || null,
  });
  const issues = validateVisualWorkflowV3Definition(definition);
  if (issues.length) {
    return fail(400, "invalid_graph", "Fix workflow validation issues before testing.", { issues });
  }

  return ok({
    idempotencyKey: `test:${parsed.data.idempotencyKey}`,
    definitionVersion: workflow.definitionVersion,
    ...buildVisualWorkflowRunInput({
      definition,
      mode: parsed.data.mode,
      mockOutputs: parsed.data.mockOutputs,
      realNodeIds: parsed.data.realNodeIds,
      mockFailures: parsed.data.mockFailures,
      inputSnapshot: parsed.data.inputSnapshot,
    }),
  });
}

/** Works out a run of the published version for go-svc to save. */
async function prepareWorkflowRun(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const visualWorkflowId = asString(payload.visualWorkflowId);
  const parsed = createVisualWorkflowRunBodySchema.safeParse({
    idempotencyKey: payload.idempotencyKey,
    ...(payload.inputSnapshot === undefined ? {} : { inputSnapshot: payload.inputSnapshot }),
  });
  if (!visualWorkflowId || !parsed.success) {
    return fail(400, "invalid_visual_workflow_run", "Invalid visual workflow run payload");
  }

  const workflow = await getVisualWorkflowById({ organizationId, visualWorkflowId });
  if (!workflow || workflow.status === "archived") {
    return fail(404, "visual_workflow_not_found", "Visual workflow not found");
  }
  if (!workflow.publishedDefinition) {
    return fail(400, "workflow_not_published", "Publish a version before running.");
  }

  const definitionVersion = workflow.publishedVersion ?? workflow.definitionVersion;
  return ok({
    idempotencyKey: buildVisualWorkflowManualIdempotencyKey({
      visualWorkflowId,
      definitionVersion,
      idempotencyKey: parsed.data.idempotencyKey,
    }),
    definitionVersion,
    ...buildVisualWorkflowRunInput({
      definition: workflow.publishedDefinition,
      inputSnapshot: parsed.data.inputSnapshot,
    }),
  });
}

/**
 * Starts the workflow of a run go-svc saved, once. A run that does not start stays queued: its
 * outbox row makes the recovery cron try again.
 */
async function startVisualWorkflowRun(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const parsed = visualWorkflowRunStartSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, "invalid_request_body", "visual workflow and run are required");
  }
  const { visualWorkflowId, runId } = parsed.data;
  const run = await getVisualWorkflowRunById({ organizationId, visualWorkflowId, runId });
  if (!run) {
    return fail(404, "visual_workflow_run_not_found", "Visual workflow run not found");
  }
  if (run.status !== "queued") {
    return ok({ started: false });
  }
  try {
    const { enqueuedNow } = await enqueueVisualWorkflowRunOnce({
      runId,
      organizationId,
      enqueue: async () => {
        await createVisualWorkflowExecutionQueue().enqueue({
          visualWorkflowRunId: runId,
          visualWorkflowId,
          organizationId,
        });
      },
    });
    return ok({ started: enqueuedNow });
  } catch (error) {
    logger.error(
      { runId, organizationId, err: serializeErrorForLog(error) },
      "visual workflow run not started",
    );
    return fail(503, "workflow_queue_unavailable", "The workflow queue is unavailable");
  }
}

/** Signs a workflow's webhook URL for go-svc, which has no copy of the signing key. */
async function visualWorkflowWebhookUrl(
  organizationId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const visualWorkflowId = asString(payload.visualWorkflowId);
  const parsed = workflowWebhookUrlQuerySchema.safeParse({ tokenVersion: payload.tokenVersion });
  if (!visualWorkflowId || !parsed.success) {
    return fail(400, "invalid_token_version", "Invalid webhook URL request");
  }
  if (!env.HYPERLOCALISE_PUBLIC_APP_URL) {
    return fail(503, "webhook_url_unconfigured", "The public app URL is not configured.");
  }

  const workflow = await getVisualWorkflowById({ organizationId, visualWorkflowId });
  if (!workflow || workflow.status === "archived") {
    return fail(404, "visual_workflow_not_found", "Visual workflow not found");
  }

  return ok({
    webhookUrl: {
      url: buildVisualWorkflowWebhookUrl({
        origin: new URL(env.HYPERLOCALISE_PUBLIC_APP_URL).origin,
        visualWorkflowId: workflow.id,
        tokenVersion: parsed.data.tokenVersion,
      }),
    },
  });
}
