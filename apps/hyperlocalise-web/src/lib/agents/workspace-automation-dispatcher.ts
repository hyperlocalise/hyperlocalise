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
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { createLogger } from "@/lib/log";
import { composeWorkspaceAutomationInstructions } from "@/agents/automations/workspace/agent/compose-workspace-instructions";
import {
  buildWorkspaceOrchestratorPlan,
  planHasActionableTool,
} from "@/agents/automations/workspace/agent/plan";

import {
  buildWorkspaceContentfulWebhookAutomationIdempotencyKey,
  buildWorkspaceGithubPushAutomationIdempotencyKey,
  buildWorkspaceGoogleDriveChangeAutomationIdempotencyKey,
  buildWorkspaceIntercomPushAutomationIdempotencyKey,
  buildWorkspaceManualAutomationIdempotencyKey,
  buildWorkspaceScheduledAutomationIdempotencyKey,
  buildWorkspaceSourceUploadAutomationIdempotencyKey,
  buildWorkspaceSourceUploadManualRunIdempotencyKey,
} from "./workspace-automation-idempotency";
import {
  hasWorkspaceAutomationGithubWorkflow,
  workspaceAutomationShouldDispatchOnGithubPullRequest,
  workspaceAutomationShouldDispatchOnGithubPush,
} from "./workspace-automation-github-mapping";
import {
  advanceWorkspaceAutomationNextRun,
  createWorkspaceAutomationRun,
  enqueueWorkspaceAutomationRunOnce,
  getWorkspaceAutomationById,
  getWorkspaceAutomationRunByIdempotencyKey,
  listContentSyncAutomations,
  listDueContentfulWorkspaceAutomations,
  listGoogleDriveTriggerWorkspaceAutomations,
  listSourceUploadWorkspaceAutomations,
  listWorkspaceAutomations,
} from "./workspace-automations";
import {
  hasWorkspaceAutomationContentfulWorkflow,
  hasWorkspaceAutomationCreateNativeTmsJobTool,
  isContentSyncAutomation,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationRunRecord,
  type WorkspaceAutomationRunTriggerSource,
} from "./workspace-automation-types";
import type { WorkspaceAutomationExecutionQueue } from "@/lib/workflow/types";
import { createWorkspaceAutomationExecutionQueue } from "@/workflows/adapters";
import type { ActivityActorKind } from "@/lib/activity-log/activity-log-contract";
import { computeGoogleDriveSelectionFingerprint } from "@/lib/google-drive/import-google-drive-files";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";

const logger = createLogger("workspace-automation-dispatch");

export type WorkspaceAutomationDispatchResult =
  | {
      outcome: "enqueued";
      runId: string;
      inserted: boolean;
    }
  | {
      outcome: "skipped";
      runId: string;
      inserted: boolean;
      skipReason: string;
    };

function orchestratorQueue(input?: WorkspaceAutomationExecutionQueue) {
  return input ?? createWorkspaceAutomationExecutionQueue();
}

const MAX_RETRYABLE_DISPATCH_ATTEMPTS = 20;

function isTerminalRunStatus(status: string) {
  return (
    status === "succeeded" || status === "failed" || status === "skipped" || status === "cancelled"
  );
}

function isRetryableRunStatus(status: string) {
  return status === "failed" || status === "cancelled";
}

function buildRetryAttemptIdempotencyKey(idempotencyKey: string, attempt: number) {
  return attempt === 0 ? idempotencyKey : `${idempotencyKey}:retry:${attempt}`;
}

/**
 * Content-keyed triggers reuse the same idempotency key for identical inputs, so a run that
 * ended in `failed` or `cancelled` would otherwise pin every later dispatch to that dead run.
 * Walking a bounded chain of attempt-suffixed keys keeps duplicates deduplicated while letting
 * the next dispatch start a fresh run, and keeps concurrent retries on one key so they collapse
 * into a single run.
 */
async function resolveDispatchTargetRun(input: {
  organizationId: string;
  automationId: string;
  idempotencyKey: string;
  retryFailedRuns: boolean;
}): Promise<{ idempotencyKey: string; existing: WorkspaceAutomationRunRecord | null }> {
  let resolved: { idempotencyKey: string; existing: WorkspaceAutomationRunRecord | null } = {
    idempotencyKey: input.idempotencyKey,
    existing: null,
  };

  for (let attempt = 0; attempt <= MAX_RETRYABLE_DISPATCH_ATTEMPTS; attempt += 1) {
    const idempotencyKey = buildRetryAttemptIdempotencyKey(input.idempotencyKey, attempt);
    const existing = await getWorkspaceAutomationRunByIdempotencyKey({
      organizationId: input.organizationId,
      automationId: input.automationId,
      idempotencyKey,
    });
    resolved = { idempotencyKey, existing };

    if (!existing || !input.retryFailedRuns || !isRetryableRunStatus(existing.status)) {
      return resolved;
    }
  }

  return resolved;
}

function resolveTemplateSkillId(inputSnapshot: Record<string, unknown>) {
  return typeof inputSnapshot.templateSkillId === "string" ? inputSnapshot.templateSkillId : null;
}

function resolveContentfulDispatchSkipReason(input: {
  automation: WorkspaceAutomationRecord;
  entryId: string | null;
  triggerSource: WorkspaceAutomationRunTriggerSource;
}) {
  const contentful = input.automation.toolConfig.contentful;
  if (!hasWorkspaceAutomationContentfulWorkflow(input.automation.toolConfig)) {
    return null;
  }

  if (!contentful?.connectionId) {
    return "contentful_connection_missing";
  }
  if (!input.automation.projectId?.trim()) {
    return "contentful_project_missing";
  }
  if (!contentful.sourceLocale?.trim()) {
    return "contentful_source_locale_missing";
  }
  if (!contentful.targetLocales?.length) {
    return "contentful_target_locales_missing";
  }
  if (!input.entryId) {
    return "contentful_entry_id_missing";
  }

  return null;
}

/** What a run records as its input, and why it would be skipped. Writes nothing. */
function buildWorkspaceAutomationRunInput(input: {
  automation: WorkspaceAutomationRecord;
  inputSnapshot?: Record<string, unknown>;
  preDispatchSkipReason?: string | null;
}): { inputSnapshot: Record<string, unknown>; skipReason: string | null } {
  const snapshot = {
    automationConfigVersion: input.automation.configVersion,
    automationName: input.automation.name,
    instructions: input.automation.instructions,
    ...input.inputSnapshot,
    skillIds: input.automation.skillIds ?? [],
  };

  const templateSkillId = resolveTemplateSkillId(snapshot);
  const operation =
    typeof input.inputSnapshot?.operation === "string" ? input.inputSnapshot.operation : null;
  const plan = buildWorkspaceOrchestratorPlan(input.automation, { templateSkillId, operation });
  const skipReason =
    input.preDispatchSkipReason ??
    (!isContentSyncAutomation(input.automation) && !planHasActionableTool(plan)
      ? "no_enabled_tools"
      : null);

  return {
    inputSnapshot: {
      ...snapshot,
      effectiveInstructions: composeWorkspaceAutomationInstructions({
        templateSkillId,
        skillIds: snapshot.skillIds,
        userOverride: input.automation.instructions,
        triggerMode: input.automation.triggerConfig.mode,
        plan,
      }),
    },
    skipReason,
  };
}

async function dispatchWorkspaceAutomationViaOrchestrator(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  triggerSource: WorkspaceAutomationRunTriggerSource;
  idempotencyKey: string;
  inputSnapshot?: Record<string, unknown>;
  preDispatchSkipReason?: string | null;
  retryFailedRuns?: boolean;
  actorKind?: ActivityActorKind;
  actorUserId?: string | null;
  actorCredentialId?: string | null;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult> {
  const { inputSnapshot, skipReason } = buildWorkspaceAutomationRunInput(input);

  const { idempotencyKey, existing } = await resolveDispatchTargetRun({
    organizationId: input.organizationId,
    automationId: input.automation.id,
    idempotencyKey: input.idempotencyKey,
    retryFailedRuns: input.retryFailedRuns ?? false,
  });

  if (existing && isTerminalRunStatus(existing.status)) {
    if (existing.status === "skipped") {
      return {
        outcome: "skipped",
        runId: existing.id,
        inserted: false,
        skipReason:
          typeof existing.outputSummary.skipReason === "string"
            ? existing.outputSummary.skipReason
            : "automation_skipped",
      };
    }

    return {
      outcome: "enqueued",
      runId: existing.id,
      inserted: false,
    };
  }

  const run =
    existing ??
    (await createWorkspaceAutomationRun({
      automationId: input.automation.id,
      organizationId: input.organizationId,
      triggerSource: input.triggerSource,
      status: skipReason ? "skipped" : "queued",
      idempotencyKey,
      inputSnapshot,
      completedAt: skipReason ? new Date() : null,
      outputSummary: skipReason ? { skipReason } : {},
      actorKind: input.actorKind,
      actorUserId: input.actorUserId,
      actorCredentialId: input.actorCredentialId,
    }));

  const inserted = !existing;

  if (skipReason) {
    return {
      outcome: "skipped",
      runId: run.id,
      inserted,
      skipReason,
    };
  }

  if (
    typeof run.outputSummary.orchestratorEnqueuedAt === "string" &&
    run.outputSummary.orchestratorEnqueuedAt.length > 0
  ) {
    return {
      outcome: "enqueued",
      runId: run.id,
      inserted: false,
    };
  }

  const enqueued = await enqueueWorkspaceAutomationRunOnce({
    runId: run.id,
    organizationId: input.organizationId,
    enqueue: async () => {
      await orchestratorQueue(input.queue).enqueue({
        workspaceAutomationRunId: run.id,
        organizationId: input.organizationId,
      });
    },
  });

  const insertedRun = enqueued ? inserted : false;
  if (insertedRun) {
    serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.automationRunStarted, {
      status: "queued",
      source: input.triggerSource,
    });
  }

  return {
    outcome: "enqueued",
    runId: run.id,
    inserted: insertedRun,
  };
}

/** A manual run's key, input and skip reason, or null when the automation cannot run by hand. */
function buildManualWorkspaceAutomationRun(input: {
  automation: WorkspaceAutomationRecord;
  idempotencyKey: string;
  inputSnapshot?: Record<string, unknown>;
}) {
  if (input.automation.status !== "active") {
    return null;
  }

  const isContentSync = isContentSyncAutomation(input.automation);
  if (
    !isContentSync &&
    input.automation.triggerConfig.mode !== "manual" &&
    input.automation.triggerConfig.mode !== "scheduled" &&
    input.automation.triggerConfig.mode !== "google_drive"
  ) {
    return null;
  }

  if (!isContentSync) {
    const operation =
      typeof input.inputSnapshot?.operation === "string" ? input.inputSnapshot.operation : null;
    const plan = buildWorkspaceOrchestratorPlan(input.automation, {
      templateSkillId:
        typeof input.inputSnapshot?.templateSkillId === "string"
          ? input.inputSnapshot.templateSkillId
          : null,
      operation,
    });
    if (!planHasActionableTool(plan)) {
      return null;
    }
  }

  const contentfulEntryId =
    typeof input.inputSnapshot?.entryId === "string"
      ? input.inputSnapshot.entryId
      : (input.automation.toolConfig.contentful?.entryId ?? null);

  const isIntercomPush = input.inputSnapshot?.operation === "push_approved";
  const idempotencyKey = isIntercomPush
    ? buildWorkspaceIntercomPushAutomationIdempotencyKey({
        automationId: input.automation.id,
        configVersion: input.automation.configVersion,
        clientKey: input.idempotencyKey,
      })
    : buildWorkspaceManualAutomationIdempotencyKey({
        automationId: input.automation.id,
        configVersion: input.automation.configVersion,
        idempotencyKey: input.idempotencyKey,
      });

  return {
    idempotencyKey,
    inputSnapshot: {
      ...input.inputSnapshot,
      manualIdempotencyKey: input.idempotencyKey,
      entryId: contentfulEntryId ?? undefined,
    },
    preDispatchSkipReason: resolveContentfulDispatchSkipReason({
      automation: input.automation,
      entryId: contentfulEntryId,
      triggerSource: "manual",
    }),
  };
}

/**
 * Works out a manual run without saving it. go-svc saves the run and then asks for its workflow
 * (`apps/go-svc/automations-run-start.go`).
 */
export function prepareManualWorkspaceAutomationRun(input: {
  automation: WorkspaceAutomationRecord;
  idempotencyKey: string;
  inputSnapshot?: Record<string, unknown>;
}): {
  idempotencyKey: string;
  inputSnapshot: Record<string, unknown>;
  skipReason: string | null;
} | null {
  const manual = buildManualWorkspaceAutomationRun(input);
  if (!manual) {
    return null;
  }
  return {
    idempotencyKey: manual.idempotencyKey,
    ...buildWorkspaceAutomationRunInput({ automation: input.automation, ...manual }),
  };
}

export async function dispatchManualWorkspaceAutomationRun(input: {
  automation: WorkspaceAutomationRecord;
  idempotencyKey: string;
  inputSnapshot?: Record<string, unknown>;
  queue?: WorkspaceAutomationExecutionQueue;
  actorKind?: ActivityActorKind;
  actorUserId?: string | null;
  actorCredentialId?: string | null;
}): Promise<WorkspaceAutomationDispatchResult | null> {
  const manual = buildManualWorkspaceAutomationRun(input);
  if (!manual) {
    return null;
  }

  return dispatchWorkspaceAutomationViaOrchestrator({
    organizationId: input.automation.organizationId,
    automation: input.automation,
    triggerSource: "manual",
    ...manual,
    queue: input.queue,
    actorKind: input.actorKind,
    actorUserId: input.actorUserId,
    actorCredentialId: input.actorCredentialId,
  });
}

export async function dispatchWorkspaceAutomationForSchedule(input: {
  automation: WorkspaceAutomationRecord;
  scheduledRunAt: Date;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult | null> {
  if (input.automation.status !== "active") {
    return null;
  }

  if (input.automation.triggerConfig.mode !== "scheduled") {
    return null;
  }

  const plan = buildWorkspaceOrchestratorPlan(input.automation);
  if (!planHasActionableTool(plan)) {
    return null;
  }

  const contentfulEntryId = input.automation.toolConfig.contentful?.entryId ?? null;

  return dispatchWorkspaceAutomationViaOrchestrator({
    organizationId: input.automation.organizationId,
    automation: input.automation,
    triggerSource: "scheduled",
    idempotencyKey: buildWorkspaceScheduledAutomationIdempotencyKey({
      automationId: input.automation.id,
      configVersion: input.automation.configVersion,
      scheduledRunAt: input.scheduledRunAt,
    }),
    inputSnapshot: {
      scheduledRunAt: input.scheduledRunAt.toISOString(),
      entryId: contentfulEntryId ?? undefined,
    },
    preDispatchSkipReason: resolveContentfulDispatchSkipReason({
      automation: input.automation,
      entryId: contentfulEntryId,
      triggerSource: "scheduled",
    }),
    queue: input.queue,
  });
}

export async function dispatchWorkspaceAutomationsForGithubPush(input: {
  deliveryId: string;
  organizationId: string;
  githubInstallationRepositoryId: string;
  branch: string;
  /** The repository's default branch, from the push; a content sync without a branch reads it. */
  defaultBranch?: string;
  commitBefore: string;
  commitAfter: string;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult[]> {
  const automations = (
    await listWorkspaceAutomations({
      organizationId: input.organizationId,
      status: "active",
      limit: 100,
    })
  ).filter(
    (automation) =>
      automation.repositoryTarget.kind === "github" &&
      automation.repositoryTarget.githubInstallationRepositoryId ===
        input.githubInstallationRepositoryId &&
      workspaceAutomationShouldDispatchOnGithubPush(automation, input.branch, {
        defaultBranch: input.defaultBranch,
      }),
  );

  const results: WorkspaceAutomationDispatchResult[] = [];

  for (const automation of automations) {
    try {
      const result = await dispatchWorkspaceAutomationViaOrchestrator({
        organizationId: input.organizationId,
        automation,
        triggerSource: "github",
        idempotencyKey: buildWorkspaceGithubPushAutomationIdempotencyKey({
          automationId: automation.id,
          configVersion: automation.configVersion,
          githubDeliveryId: input.deliveryId,
        }),
        inputSnapshot: {
          githubDeliveryId: input.deliveryId,
          pushBranch: input.branch,
          commitBefore: input.commitBefore,
          commitAfter: input.commitAfter,
        },
        queue: input.queue,
      });
      results.push(result);
    } catch (error) {
      logger.error(
        {
          automationId: automation.id,
          deliveryId: input.deliveryId,
          error: error instanceof Error ? error.message : String(error),
        },
        "workspace automation github push dispatch failed",
      );
    }
  }

  return results;
}

export async function dispatchWorkspaceAutomationsForGithubPullRequest(input: {
  deliveryId: string;
  organizationId: string;
  githubInstallationRepositoryId: string;
  action: string;
  pullRequestNumber: number;
  pullRequestUrl?: string;
  baseBranch: string;
  headBranch: string;
  commitBefore: string;
  commitAfter: string;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult[]> {
  const automations = (
    await listWorkspaceAutomations({
      organizationId: input.organizationId,
      status: "active",
      limit: 100,
    })
  ).filter(
    (automation) =>
      automation.repositoryTarget.kind === "github" &&
      automation.repositoryTarget.githubInstallationRepositoryId ===
        input.githubInstallationRepositoryId &&
      workspaceAutomationShouldDispatchOnGithubPullRequest(automation, input.baseBranch),
  );

  const results: WorkspaceAutomationDispatchResult[] = [];

  for (const automation of automations) {
    try {
      const result = await dispatchWorkspaceAutomationViaOrchestrator({
        organizationId: input.organizationId,
        automation,
        triggerSource: "github",
        idempotencyKey: buildWorkspaceGithubPushAutomationIdempotencyKey({
          automationId: automation.id,
          configVersion: automation.configVersion,
          githubDeliveryId: input.deliveryId,
        }),
        inputSnapshot: {
          githubDeliveryId: input.deliveryId,
          githubEvent: "pull_request",
          githubAction: input.action,
          pullRequestNumber: input.pullRequestNumber,
          pullRequestUrl: input.pullRequestUrl,
          baseBranch: input.baseBranch,
          headBranch: input.headBranch,
          pushBranch: input.baseBranch,
          commitBefore: input.commitBefore,
          commitAfter: input.commitAfter,
        },
        queue: input.queue,
      });
      results.push(result);
    } catch (error) {
      logger.error(
        {
          automationId: automation.id,
          deliveryId: input.deliveryId,
          error: error instanceof Error ? error.message : String(error),
        },
        "workspace automation github pull request dispatch failed",
      );
    }
  }

  return results;
}

export async function dispatchWorkspaceAutomationForScheduleAndAdvance(input: {
  automation: WorkspaceAutomationRecord;
  scheduledRunAt: Date;
  completedAt?: Date;
  queue?: WorkspaceAutomationExecutionQueue;
}) {
  const result = await dispatchWorkspaceAutomationForSchedule({
    automation: input.automation,
    scheduledRunAt: input.scheduledRunAt,
    queue: input.queue,
  });
  await advanceWorkspaceAutomationNextRun({
    automationId: input.automation.id,
    organizationId: input.automation.organizationId,
    completedAt: input.completedAt,
  });
  return result;
}

export async function dispatchWorkspaceAutomationsForContentfulWebhook(input: {
  organizationId: string;
  connectionId: string;
  contentfulWebhookEventId: string;
  entryId: string | null;
  contentTypeId?: string | null;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult[]> {
  const [candidateAutomations, contentSyncAutomations] = await Promise.all([
    listWorkspaceAutomations({
      organizationId: input.organizationId,
      status: "active",
      contentfulWebhookConnectionId: input.connectionId,
      contentfulWebhookContentTypeId: input.contentTypeId,
      limit: 100,
    }),
    listContentSyncAutomations({
      organizationId: input.organizationId,
      contentfulConnectionId: input.connectionId,
      status: "active",
    }),
  ]);
  const automations = [
    ...candidateAutomations.filter((automation) =>
      hasWorkspaceAutomationContentfulWorkflow(automation.toolConfig),
    ),
    ...contentSyncAutomations.filter((automation) => {
      const types = automation.syncConfig?.contentTypeIds ?? [];
      if (types.length === 0 || !input.contentTypeId) {
        return true;
      }
      return types.includes(input.contentTypeId);
    }),
  ];

  logger.info(
    {
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      contentfulWebhookEventId: input.contentfulWebhookEventId,
      hasEntryId: Boolean(input.entryId),
      hasContentTypeId: Boolean(input.contentTypeId),
      candidateAutomationCount: candidateAutomations.length,
      runnableAutomationCount: automations.length,
    },
    "workspace automation contentful webhook automations resolved",
  );

  const results: WorkspaceAutomationDispatchResult[] = [];
  for (const automation of automations) {
    try {
      const result = await dispatchWorkspaceAutomationViaOrchestrator({
        organizationId: input.organizationId,
        automation,
        triggerSource: "contentful",
        idempotencyKey: buildWorkspaceContentfulWebhookAutomationIdempotencyKey({
          automationId: automation.id,
          configVersion: automation.configVersion,
          contentfulWebhookEventId: input.contentfulWebhookEventId,
        }),
        inputSnapshot: {
          connectionId: input.connectionId,
          entryId: input.entryId ?? undefined,
          contentTypeId: input.contentTypeId ?? undefined,
          contentfulWebhookEventId: input.contentfulWebhookEventId,
        },
        preDispatchSkipReason: resolveContentfulDispatchSkipReason({
          automation,
          entryId: input.entryId,
          triggerSource: "contentful",
        }),
        queue: input.queue,
      });
      results.push(result);
    } catch (error) {
      logger.error(
        {
          automationId: automation.id,
          contentfulWebhookEventId: input.contentfulWebhookEventId,
          error: error instanceof Error ? error.message : String(error),
        },
        "workspace automation contentful webhook dispatch failed",
      );
    }
  }

  return results;
}

export async function dispatchContentfulWorkspaceAutomationForSchedule(input: {
  automation: WorkspaceAutomationRecord;
  scheduledRunAt: Date;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult | null> {
  return dispatchWorkspaceAutomationForSchedule({
    automation: input.automation,
    scheduledRunAt: input.scheduledRunAt,
    queue: input.queue,
  });
}

export async function dispatchContentfulWorkspaceAutomationForManual(input: {
  automation: WorkspaceAutomationRecord;
  idempotencyKey?: string | null;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult | null> {
  if (!input.idempotencyKey) {
    return null;
  }

  return dispatchManualWorkspaceAutomationRun({
    automation: input.automation,
    idempotencyKey: input.idempotencyKey,
    queue: input.queue,
  });
}

export async function dispatchDueContentfulWorkspaceAutomations(input?: {
  now?: Date;
  limit?: number;
  queue?: WorkspaceAutomationExecutionQueue;
  skipAutomationIds?: ReadonlySet<string>;
}) {
  const now = input?.now ?? new Date();
  const automations = await listDueContentfulWorkspaceAutomations({
    now,
    limit: input?.limit,
  });

  const results: WorkspaceAutomationDispatchResult[] = [];
  for (const automation of automations) {
    if (input?.skipAutomationIds?.has(automation.id)) {
      continue;
    }

    if (
      hasWorkspaceAutomationGithubWorkflow(automation.toolConfig) &&
      automation.repositoryTarget.kind === "github"
    ) {
      continue;
    }

    const scheduledRunAt = automation.nextRunAt ? new Date(automation.nextRunAt) : now;
    try {
      const result = await dispatchWorkspaceAutomationForSchedule({
        automation,
        scheduledRunAt,
        queue: input?.queue,
      });
      await advanceWorkspaceAutomationNextRun({
        automationId: automation.id,
        organizationId: automation.organizationId,
        completedAt: now,
      });
      if (result) {
        results.push(result);
      }
    } catch (error) {
      logger.error(
        {
          automationId: automation.id,
          error: error instanceof Error ? error.message : String(error),
        },
        "workspace automation contentful scheduled dispatch failed",
      );
    }
  }

  return results;
}

const GOOGLE_DRIVE_CHANGE_CHECK_CONCURRENCY = 4;

/**
 * Starts a run for each Google Drive-triggered automation whose watched files changed since its
 * last run. Unchanged files resolve to the run that already exists for that state, so a tick
 * that finds nothing new starts nothing.
 */
export async function dispatchChangedGoogleDriveWorkspaceAutomations(input?: {
  limit?: number;
  queue?: WorkspaceAutomationExecutionQueue;
  skipAutomationIds?: ReadonlySet<string>;
}): Promise<WorkspaceAutomationDispatchResult[]> {
  const automations = (
    await listGoogleDriveTriggerWorkspaceAutomations({ limit: input?.limit })
  ).filter((automation) => !input?.skipAutomationIds?.has(automation.id));

  const results = await mapWithConcurrency(
    automations,
    GOOGLE_DRIVE_CHANGE_CHECK_CONCURRENCY,
    async (automation) => {
      try {
        return await dispatchGoogleDriveChangeToAutomation({ automation, queue: input?.queue });
      } catch (error) {
        logger.error(
          {
            automationId: automation.id,
            error: error instanceof Error ? error.message : String(error),
          },
          "workspace automation google drive change dispatch failed",
        );
        return null;
      }
    },
  );

  return results.filter((result): result is WorkspaceAutomationDispatchResult => result !== null);
}

async function dispatchGoogleDriveChangeToAutomation(input: {
  automation: WorkspaceAutomationRecord;
  queue?: WorkspaceAutomationExecutionQueue;
}): Promise<WorkspaceAutomationDispatchResult | null> {
  const { automation } = input;
  if (automation.status !== "active" || automation.triggerConfig.mode !== "google_drive") {
    return null;
  }

  const selection = await computeGoogleDriveSelectionFingerprint({
    organizationId: automation.organizationId,
    automation,
  });
  if (isErr(selection) && selection.error.code === "google_drive_access_lost") {
    // Without a run, nobody would learn that files stopped arriving. One a day fails and says why.
    return dispatchWorkspaceAutomationViaOrchestrator({
      organizationId: automation.organizationId,
      automation,
      triggerSource: "google_drive",
      idempotencyKey: buildWorkspaceGoogleDriveChangeAutomationIdempotencyKey({
        automationId: automation.id,
        configVersion: automation.configVersion,
        selectionFingerprint: `access-lost:${new Date().toISOString().slice(0, 10)}`,
      }),
      inputSnapshot: {},
      retryFailedRuns: false,
      queue: input.queue,
    });
  }
  if (isErr(selection)) {
    logger.warn(
      { automationId: automation.id, code: selection.error.code },
      "workspace automation google drive change check skipped",
    );
    return null;
  }
  // Nothing to import yet; the first file added starts the first run.
  if (selection.value.fileCount === 0 && selection.value.missingCount === 0) {
    return null;
  }

  return dispatchWorkspaceAutomationViaOrchestrator({
    organizationId: automation.organizationId,
    automation,
    triggerSource: "google_drive",
    idempotencyKey: buildWorkspaceGoogleDriveChangeAutomationIdempotencyKey({
      automationId: automation.id,
      configVersion: automation.configVersion,
      selectionFingerprint: selection.value.fingerprint,
    }),
    inputSnapshot: {
      googleDriveSelectionFingerprint: selection.value.fingerprint,
      googleDriveFileCount: selection.value.fileCount,
    },
    // A failed run is not retried every tick; the next change to the files starts a new one.
    retryFailedRuns: false,
    queue: input.queue,
  });
}

type WorkspaceAutomationSourceUploadInput = {
  organizationId: string;
  projectId: string;
  sourceFileId: string;
  sourceFileVersionId: string;
  sourcePath: string;
  sourceHash?: string | null;
  forceNewRun?: boolean;
  queue?: WorkspaceAutomationExecutionQueue;
};

async function dispatchSourceUploadToAutomation(input: {
  automation: WorkspaceAutomationRecord;
  sourceUpload: WorkspaceAutomationSourceUploadInput;
}): Promise<WorkspaceAutomationDispatchResult | null> {
  const { automation, sourceUpload } = input;
  if (
    automation.status !== "active" ||
    automation.triggerConfig.mode !== "source_upload" ||
    automation.projectId !== sourceUpload.projectId ||
    !hasWorkspaceAutomationCreateNativeTmsJobTool(automation.toolConfig)
  ) {
    return null;
  }

  const idempotencyKey = sourceUpload.forceNewRun
    ? buildWorkspaceSourceUploadManualRunIdempotencyKey({
        automationId: automation.id,
        configVersion: automation.configVersion,
        projectId: sourceUpload.projectId,
        sourcePath: sourceUpload.sourcePath,
        sourceFileVersionId: sourceUpload.sourceFileVersionId,
        runNonce: crypto.randomUUID(),
      })
    : buildWorkspaceSourceUploadAutomationIdempotencyKey({
        automationId: automation.id,
        configVersion: automation.configVersion,
        projectId: sourceUpload.projectId,
        sourcePath: sourceUpload.sourcePath,
        sourceHash: sourceUpload.sourceHash,
        sourceFileVersionId: sourceUpload.sourceFileVersionId,
      });

  return dispatchWorkspaceAutomationViaOrchestrator({
    organizationId: sourceUpload.organizationId,
    automation,
    triggerSource: "source_upload",
    idempotencyKey,
    inputSnapshot: {
      projectId: sourceUpload.projectId,
      sourceFileId: sourceUpload.sourceFileId,
      sourceFileVersionId: sourceUpload.sourceFileVersionId,
      sourcePath: sourceUpload.sourcePath,
      sourceHash: sourceUpload.sourceHash ?? undefined,
    },
    retryFailedRuns: !sourceUpload.forceNewRun,
    queue: sourceUpload.queue,
  });
}

export async function dispatchWorkspaceAutomationForSourceUpload(
  input: WorkspaceAutomationSourceUploadInput & { automationId: string },
): Promise<WorkspaceAutomationDispatchResult | null> {
  const automation = await getWorkspaceAutomationById({
    organizationId: input.organizationId,
    automationId: input.automationId,
  });
  if (!automation) {
    return null;
  }

  return dispatchSourceUploadToAutomation({ automation, sourceUpload: input });
}

export async function dispatchWorkspaceAutomationsForSourceUpload(
  input: WorkspaceAutomationSourceUploadInput,
): Promise<WorkspaceAutomationDispatchResult[]> {
  const automations = await listSourceUploadWorkspaceAutomations({
    organizationId: input.organizationId,
    projectId: input.projectId,
  });

  logger.info(
    {
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourceFileVersionId: input.sourceFileVersionId,
      automationCount: automations.length,
    },
    "workspace automation source upload automations resolved",
  );

  const results: WorkspaceAutomationDispatchResult[] = [];

  for (const automation of automations) {
    try {
      const result = await dispatchSourceUploadToAutomation({
        automation,
        sourceUpload: input,
      });
      if (result) {
        results.push(result);
      }
    } catch (error) {
      logger.error(
        {
          automationId: automation.id,
          sourceFileVersionId: input.sourceFileVersionId,
          error: error instanceof Error ? error.message : String(error),
        },
        "workspace automation source upload dispatch failed",
      );
    }
  }

  return results;
}
