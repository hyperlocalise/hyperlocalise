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
import "server-only";
import { randomUUID } from "node:crypto";

import { and, desc, eq, sql, or, isNull, lte, inArray } from "drizzle-orm";

import type { ActivityActorKind } from "@/lib/activity-log/activity-log-contract";
import { enqueueVisualWorkflowRunStartedActivity } from "@/lib/activity-log/visual-workflow-events";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";

import { encryptWorkflowPayload, decryptWorkflowPayload } from "./workflow-credentials";
import { canRunForReal } from "./editor/visual-workflow-test-data";
import { redactWorkflowSnapshot, collectWorkflowSecrets } from "./runtime/snapshots";
import { parseVisualWorkflowV3Definition } from "./schema/definition-migration";
import type { VisualWorkflowDefinition, VisualWorkflowV3Definition } from "./schema/types";
import type { VisualWorkflowRecord } from "./visual-workflow-types";
import { getVisualWorkflowById } from "./visual-workflows";
import type {
  VisualWorkflowNodeRunRecord,
  VisualWorkflowNodeRunStatus,
  VisualWorkflowRunRecord,
  VisualWorkflowRunStatus,
  VisualWorkflowRunTriggerSource,
} from "./visual-workflow-run-types";
import {
  isRetryWakePending,
  parseRetryResumeState,
  type RetryResumeState,
} from "./runtime/retry-delay";
import { parseWaitResumeState, type WaitResumeState } from "./runtime/wait-schedule";
import { parseMergeResumeState, type MergeResumeState } from "./runtime/merge-timeout";
import { resolveDurableWaitMergeWake } from "./runtime/durable-resume-wake";
import { WORKFLOW_LIMITS } from "./runtime/limits";
import {
  hasWorkflowRunExceededDeadline,
  parseSubworkflowPausedMs,
  parseSubworkflowResumeState,
} from "./runtime/subworkflow-resume";

export type VisualWorkflowRunExecutionView = VisualWorkflowRunRecord & {
  executionLeaseBusy?: boolean;
  /** When set, durable workflow steps must not spin until this instant (ISO). */
  executionPausedUntil?: string;
};

type VisualWorkflowRunRow = typeof schema.visualWorkflowRuns.$inferSelect;
type VisualWorkflowNodeRunRow = typeof schema.visualWorkflowNodeRuns.$inferSelect;

const EXECUTION_PLAN_VERSION = 3;
const DEFINITION_SNAPSHOT_KEY = "definitionSnapshot";
const logger = createLogger("visual-workflow-runs");

const TERMINAL_VISUAL_WORKFLOW_RUN_STATUSES = new Set<VisualWorkflowRunStatus>([
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
  "needs_attention",
]);

function buildRunInputSnapshot(input: {
  triggerInput?: Record<string, unknown>;
  definition: VisualWorkflowV3Definition;
}): Record<string, unknown> {
  const { [DEFINITION_SNAPSHOT_KEY]: _ignored, ...triggerInput } = input.triggerInput ?? {};
  return {
    ...triggerInput,
    [DEFINITION_SNAPSHOT_KEY]: input.definition,
    executionPlanVersion: EXECUTION_PLAN_VERSION,
  };
}

function resolveRunDefinition(input: {
  run: VisualWorkflowRunRecord;
  workflow: VisualWorkflowRecord;
}): VisualWorkflowV3Definition | null {
  const snapshot = input.run.inputSnapshot[DEFINITION_SNAPSHOT_KEY];

  try {
    return parseVisualWorkflowV3Definition(snapshot);
  } catch {
    if (input.run.definitionVersion === input.workflow.definitionVersion) {
      return input.workflow.definition;
    }

    return null;
  }
}

function mergeRunOutputSummary(
  existing: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...existing,
    ...patch,
  };
}

async function claimVisualWorkflowRunForExecution(input: {
  runId: string;
  organizationId: string;
  visualWorkflowId: string;
  dbClient?: DatabaseClient;
}): Promise<
  | { kind: "claimed"; run: VisualWorkflowRunRecord; leaseToken: string }
  | { kind: "already_finished"; run: VisualWorkflowRunRecord }
  | { kind: "already_running"; run: VisualWorkflowRunRecord }
  | null
> {
  const dbClient = input.dbClient ?? db;
  const now = new Date();
  const leaseToken = randomUUID();
  const [claimed] = await dbClient
    .update(schema.visualWorkflowRuns)
    .set({
      status: "running",
      leaseToken,
      leaseExpiresAt: new Date(now.getTime() + WORKFLOW_LIMITS.leaseMs),
      startedAt: sql`coalesce(${schema.visualWorkflowRuns.startedAt}, ${now})`,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.visualWorkflowId, input.visualWorkflowId),
        or(
          eq(schema.visualWorkflowRuns.status, "queued"),
          and(
            eq(schema.visualWorkflowRuns.status, "running"),
            or(
              isNull(schema.visualWorkflowRuns.leaseExpiresAt),
              lte(schema.visualWorkflowRuns.leaseExpiresAt, now),
            ),
          ),
        ),
      ),
    )
    .returning();

  if (claimed) {
    return { kind: "claimed", run: serializeRun(claimed), leaseToken };
  }

  const run = await getVisualWorkflowRunById({
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
    runId: input.runId,
    dbClient,
  });
  if (!run) {
    return null;
  }

  if (TERMINAL_VISUAL_WORKFLOW_RUN_STATUSES.has(run.status)) {
    return { kind: "already_finished", run };
  }

  if (run.status === "running") {
    return { kind: "already_running", run };
  }

  return null;
}

async function finishVisualWorkflowRun(input: {
  runId: string;
  leaseToken?: string;
  organizationId: string;
  status: Extract<VisualWorkflowRunStatus, "succeeded" | "failed" | "cancelled">;
  error?: Record<string, unknown> | null;
  outputSummaryPatch?: Record<string, unknown>;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRunRecord | null> {
  const dbClient = input.dbClient ?? db;
  const [current] = await dbClient
    .select({ outputSummary: schema.visualWorkflowRuns.outputSummary })
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.status, "running"),
        ...(input.leaseToken ? [eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken)] : []),
      ),
    )
    .limit(1);

  if (!current) {
    const [row] = await dbClient
      .select()
      .from(schema.visualWorkflowRuns)
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, input.runId),
          eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        ),
      )
      .limit(1);

    return row ? serializeRun(row) : null;
  }

  const [row] = await dbClient
    .update(schema.visualWorkflowRuns)
    .set({
      status: input.status,
      ...(input.error !== undefined ? { error: input.error } : {}),
      outputSummary: mergeRunOutputSummary(current.outputSummary, input.outputSummaryPatch ?? {}),
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.status, "running"),
        ...(input.leaseToken ? [eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken)] : []),
      ),
    )
    .returning();

  return row ? serializeRun(row) : null;
}

async function persistRunRetryResume(input: {
  leaseToken: string;
  runId: string;
  organizationId: string;
  payload: Record<string, unknown>;
  resume: RetryResumeState;
}): Promise<void> {
  const nextPayload = { ...input.payload, retryBackoff: input.resume };
  const wakeAt = input.resume.wakeAt;
  await db
    .update(schema.visualWorkflowRuns)
    .set({
      leaseExpiresAt: wakeAt ? new Date(wakeAt) : null,
      encryptedPayload: encryptWorkflowPayload(nextPayload),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken),
      ),
    );
}

function retryResumeFromError(error: Record<string, unknown>): RetryResumeState | null {
  if (typeof error.retryNodeId !== "string" || typeof error.nextAttempt !== "number") {
    return null;
  }
  const wakeAt = typeof error.wakeAt === "string" ? error.wakeAt : undefined;
  return {
    retryNodeId: error.retryNodeId,
    nextAttempt: error.nextAttempt,
    wakeAt,
  };
}

function waitResumeSettledInNodeResults(
  resume: WaitResumeState | null | undefined,
  nodeResults: Record<string, Record<string, unknown>> | undefined,
): boolean {
  if (!resume || !nodeResults) return false;
  const output = nodeResults[resume.waitNodeId];
  const status = output?.status;
  return status === "completed" || status === "timed_out";
}

function mergeResumeSettledInNodeResults(
  resume: MergeResumeState | null | undefined,
  nodeResults: Record<string, Record<string, unknown>> | undefined,
): boolean {
  if (!resume || !nodeResults) return false;
  const output = nodeResults[resume.mergeNodeId];
  const status = output?.status;
  return status === "completed" || status === "timed_out" || status === "error";
}

async function clearRunWaitResume(input: {
  leaseToken: string;
  runId: string;
  organizationId: string;
  payload: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  if (!input.payload.waitResume) return input.payload;

  const { waitResume: _removedWait, ...payloadWithoutWait } = input.payload;
  await db
    .update(schema.visualWorkflowRuns)
    .set({
      encryptedPayload: encryptWorkflowPayload(payloadWithoutWait),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken),
      ),
    );
  return payloadWithoutWait;
}

async function clearRunMergeResume(input: {
  leaseToken: string;
  runId: string;
  organizationId: string;
  payload: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  if (!input.payload.mergeResume) return input.payload;

  const { mergeResume: _removedMerge, ...payloadWithoutMerge } = input.payload;
  await db
    .update(schema.visualWorkflowRuns)
    .set({
      encryptedPayload: encryptWorkflowPayload(payloadWithoutMerge),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken),
      ),
    );
  return payloadWithoutMerge;
}

async function persistRunWaitResume(input: {
  leaseToken: string;
  runId: string;
  organizationId: string;
  payload: Record<string, unknown>;
  resume: WaitResumeState;
  mergeResume?: MergeResumeState | null;
}): Promise<void> {
  const nextPayload = {
    ...input.payload,
    waitResume: input.resume,
    ...(input.mergeResume ? { mergeResume: input.mergeResume } : {}),
  };
  const wakeAt =
    input.mergeResume && Date.parse(input.mergeResume.wakeAt) < Date.parse(input.resume.wakeAt)
      ? input.mergeResume.wakeAt
      : input.resume.wakeAt;

  await db
    .update(schema.visualWorkflowRuns)
    .set({
      leaseExpiresAt: new Date(wakeAt),
      encryptedPayload: encryptWorkflowPayload(nextPayload),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken),
      ),
    );
}

async function persistRunMergeResume(input: {
  leaseToken: string;
  runId: string;
  organizationId: string;
  payload: Record<string, unknown>;
  resume: MergeResumeState;
}): Promise<void> {
  const nextPayload = { ...input.payload, mergeResume: input.resume };
  await db
    .update(schema.visualWorkflowRuns)
    .set({
      leaseExpiresAt: new Date(input.resume.wakeAt),
      encryptedPayload: encryptWorkflowPayload(nextPayload),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken),
      ),
    );
}

function visualWorkflowRunEnqueueCommitted(outputSummary: Record<string, unknown>): boolean {
  const marker = outputSummary.executionEnqueueCommittedAt;
  return typeof marker === "string" && marker.length > 0;
}

function visualWorkflowRunEnqueueInProgress(outputSummary: Record<string, unknown>): boolean {
  const marker = outputSummary.executionEnqueuedAt;
  return typeof marker === "string" && Date.now() - Date.parse(marker) < 180000;
}

async function clearVisualWorkflowRunEnqueueMarker(input: {
  runId: string;
  organizationId: string;
  dbClient?: DatabaseClient;
}): Promise<void> {
  const dbClient = input.dbClient ?? db;
  const [run] = await dbClient
    .select({ outputSummary: schema.visualWorkflowRuns.outputSummary })
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!run) {
    return;
  }

  const {
    executionEnqueuedAt: _executionEnqueuedAt,
    executionEnqueueCommittedAt: _executionEnqueueCommittedAt,
    ...outputSummaryWithoutEnqueueMarkers
  } = run.outputSummary;

  await dbClient
    .update(schema.visualWorkflowRuns)
    .set({
      outputSummary: outputSummaryWithoutEnqueueMarkers,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
      ),
    );
}

async function markVisualWorkflowRunEnqueueCommitted(input: {
  runId: string;
  organizationId: string;
  dbClient?: DatabaseClient;
}): Promise<void> {
  const dbClient = input.dbClient ?? db;
  const [run] = await dbClient
    .select({ outputSummary: schema.visualWorkflowRuns.outputSummary })
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!run) {
    throw new Error("visual_workflow_run_not_found");
  }

  await dbClient
    .update(schema.visualWorkflowRuns)
    .set({
      outputSummary: {
        ...run.outputSummary,
        executionEnqueueCommittedAt: new Date().toISOString(),
      },
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
      ),
    );
}

export class VisualWorkflowDispatchMismatchError extends Error {
  readonly reason: "workflow_not_active" | "workflow_definition_changed";

  constructor(reason: "workflow_not_active" | "workflow_definition_changed") {
    super(reason);
    this.name = "VisualWorkflowDispatchMismatchError";
    this.reason = reason;
  }
}

function toIsoString(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function serializeNodeRun(row: VisualWorkflowNodeRunRow): VisualWorkflowNodeRunRecord {
  return {
    id: row.id,
    runId: row.runId,
    organizationId: row.organizationId,
    nodeId: row.nodeId,
    nodeType: row.nodeType,
    iteration: row.iteration,
    attempt: row.attempt,
    status: row.status,
    inputSnapshot: row.inputSnapshot,
    outputSnapshot: row.outputSnapshot,
    error: row.error ?? null,
    startedAt: toIsoString(row.startedAt),
    finishedAt: toIsoString(row.finishedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeRun(
  row: VisualWorkflowRunRow,
  nodeRuns?: VisualWorkflowNodeRunRecord[],
  childRuns?: VisualWorkflowRunRecord[],
): VisualWorkflowRunRecord {
  return {
    id: row.id,
    traceId: row.traceId,
    parentRunId: row.parentRunId,
    parentNodeId: row.parentNodeId,
    visualWorkflowId: row.visualWorkflowId,
    organizationId: row.organizationId,
    triggerSource: row.triggerSource,
    mode: row.mode as "live" | "mock",
    ...(row.realNodeIds?.length ? { realNodeIds: row.realNodeIds } : {}),
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    definitionVersion: row.definitionVersion,
    inputSnapshot: row.inputSnapshot,
    outputSummary: row.outputSummary,
    error: row.error ?? null,
    startedAt: toIsoString(row.startedAt),
    completedAt: toIsoString(row.completedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(nodeRuns ? { nodeRuns } : {}),
    ...(childRuns ? { childRuns } : {}),
  };
}

export async function getVisualWorkflowRunById(input: {
  organizationId: string;
  visualWorkflowId: string;
  runId: string;
  includeNodeRuns?: boolean;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRunRecord | null> {
  const dbClient = input.dbClient ?? db;
  const [row] = await dbClient
    .select()
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.visualWorkflowId, input.visualWorkflowId),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  if (!input.includeNodeRuns) {
    return serializeRun(row);
  }

  const traceRows = await dbClient
    .select()
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.traceId, row.traceId),
      ),
    )
    .orderBy(schema.visualWorkflowRuns.createdAt);
  const childRowsByParent = new Map<string, VisualWorkflowRunRow[]>();
  for (const traceRow of traceRows) {
    if (!traceRow.parentRunId) continue;
    const children = childRowsByParent.get(traceRow.parentRunId) ?? [];
    children.push(traceRow);
    childRowsByParent.set(traceRow.parentRunId, children);
  }
  const traceRunIds = traceRows.map((traceRow) => traceRow.id);
  const traceNodeRows =
    traceRunIds.length === 0
      ? []
      : await dbClient
          .select()
          .from(schema.visualWorkflowNodeRuns)
          .where(
            and(
              eq(schema.visualWorkflowNodeRuns.organizationId, input.organizationId),
              inArray(schema.visualWorkflowNodeRuns.runId, traceRunIds),
            ),
          )
          .orderBy(
            schema.visualWorkflowNodeRuns.createdAt,
            schema.visualWorkflowNodeRuns.iteration,
            schema.visualWorkflowNodeRuns.attempt,
          );
  const nodeRunsByRunId = new Map<string, VisualWorkflowNodeRunRecord[]>();
  for (const nodeRow of traceNodeRows) {
    const nodeRuns = nodeRunsByRunId.get(nodeRow.runId) ?? [];
    nodeRuns.push(serializeNodeRun(nodeRow));
    nodeRunsByRunId.set(nodeRow.runId, nodeRuns);
  }
  const serializeChildren = (parentRunId: string): VisualWorkflowRunRecord[] =>
    (childRowsByParent.get(parentRunId) ?? []).map((childRow) =>
      serializeRun(
        childRow,
        nodeRunsByRunId.get(childRow.id) ?? [],
        serializeChildren(childRow.id),
      ),
    );

  return serializeRun(row, nodeRunsByRunId.get(row.id) ?? [], serializeChildren(row.id));
}

export async function getVisualWorkflowReturnedOutputs(input: {
  organizationId: string;
  runId: string;
  dbClient?: DatabaseClient;
}): Promise<Record<string, unknown>> {
  const dbClient = input.dbClient ?? db;
  const [returnNodeRun] = await dbClient
    .select({ encryptedOutput: schema.visualWorkflowNodeRuns.encryptedOutput })
    .from(schema.visualWorkflowNodeRuns)
    .where(
      and(
        eq(schema.visualWorkflowNodeRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowNodeRuns.runId, input.runId),
        eq(schema.visualWorkflowNodeRuns.nodeType, "flow.return"),
        eq(schema.visualWorkflowNodeRuns.status, "succeeded"),
      ),
    )
    .orderBy(desc(schema.visualWorkflowNodeRuns.updatedAt))
    .limit(1);
  if (!returnNodeRun?.encryptedOutput) return {};

  const execution = decryptWorkflowPayload(returnNodeRun.encryptedOutput) as {
    ok?: boolean;
    output?: { returnedOutputs?: unknown };
  };
  const returnedOutputs = execution.ok ? execution.output?.returnedOutputs : null;
  return returnedOutputs && typeof returnedOutputs === "object"
    ? (returnedOutputs as Record<string, unknown>)
    : {};
}

export async function listVisualWorkflowRuns(input: {
  organizationId: string;
  visualWorkflowId: string;
  limit?: number;
  offset?: number;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRunRecord[]> {
  const dbClient = input.dbClient ?? db;
  const rows = await dbClient
    .select()
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.visualWorkflowId, input.visualWorkflowId),
      ),
    )
    .orderBy(desc(schema.visualWorkflowRuns.createdAt))
    .limit(input.limit ?? 20)
    .offset(input.offset ?? 0);

  return rows.map((row) => serializeRun(row));
}

export async function listVisualWorkflowNodeRuns(input: {
  organizationId: string;
  runId: string;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowNodeRunRecord[]> {
  const dbClient = input.dbClient ?? db;
  const rows = await dbClient
    .select()
    .from(schema.visualWorkflowNodeRuns)
    .where(
      and(
        eq(schema.visualWorkflowNodeRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowNodeRuns.runId, input.runId),
      ),
    )
    .orderBy(schema.visualWorkflowNodeRuns.createdAt);

  return rows.map((row) => serializeNodeRun(row));
}

export async function getVisualWorkflowRunByIdempotencyKey(input: {
  organizationId: string;
  visualWorkflowId: string;
  idempotencyKey: string;
  dbClient?: DatabaseClient;
}) {
  const dbClient = input.dbClient ?? db;
  const [row] = await dbClient
    .select()
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        eq(schema.visualWorkflowRuns.visualWorkflowId, input.visualWorkflowId),
        eq(schema.visualWorkflowRuns.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);

  return row ? serializeRun(row) : null;
}

/**
 * What a run records as its input: the encrypted payload the executor reads and the snapshot
 * people see, with secrets removed. Writes nothing.
 */
export function buildVisualWorkflowRunInput(input: {
  definition: unknown;
  inputSnapshot?: Record<string, unknown>;
  mode?: "mock" | "live";
  mockOutputs?: Record<string, Record<string, unknown>>;
  realNodeIds?: readonly string[];
  mockFailures?: Record<string, { code?: string; message?: string }>;
}) {
  const definition = parseVisualWorkflowV3Definition(input.definition);
  const payload = buildRunInputSnapshot({ triggerInput: input.inputSnapshot, definition });
  const mode = input.mode ?? "live";
  const mock = mode === "mock";
  // Only steps that can be mocked can be picked to run for real, and only in a mock run.
  const realNodeIds = mock
    ? definition.nodes
        .filter((node) => input.realNodeIds?.includes(node.id) && canRunForReal(node.type))
        .map((node) => node.id)
    : [];
  return {
    mode,
    realNodeIds: mock ? realNodeIds : null,
    encryptedPayload: encryptWorkflowPayload({
      ...payload,
      mockOutputs: input.mockOutputs ?? {},
      ...(mock ? { realNodeIds, mockFailures: input.mockFailures ?? {} } : {}),
    }),
    inputSnapshot: redactWorkflowSnapshot(payload, collectWorkflowSecrets(payload)) as Record<
      string,
      unknown
    >,
  };
}

export async function createVisualWorkflowRun(input: {
  activityActor?: {
    actorCredentialId: string | null;
    actorKind: ActivityActorKind;
    actorUserId: string | null;
  };
  organizationId: string;
  visualWorkflowId: string;
  triggerSource: VisualWorkflowRunTriggerSource;
  idempotencyKey?: string | null;
  inputSnapshot?: Record<string, unknown>;
  status?: VisualWorkflowRunStatus;
  matchedDefinitionVersion?: number;
  immutableDefinitionVersion?: number;
  parentRunId?: string;
  parentNodeId?: string;
  traceId?: string;
  enqueue?: boolean;
  testDefinition?: VisualWorkflowDefinition | VisualWorkflowV3Definition;
  mode?: "mock" | "live";
  mockOutputs?: Record<string, Record<string, unknown>>;
  /** In a mock run, the steps that run for real instead of using their test data. */
  realNodeIds?: readonly string[];
  /** In a mock run, mocked steps that fail with this error instead of returning test data. */
  mockFailures?: Record<string, { code?: string; message?: string }>;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRunRecord> {
  if (!input.dbClient)
    return db.transaction((tx) => createVisualWorkflowRun({ ...input, dbClient: tx }));
  const dbClient = input.dbClient;
  const workflow = await getVisualWorkflowById({
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
    dbClient,
  });
  if (!workflow || workflow.status === "archived") {
    throw new Error("visual_workflow_not_found");
  }

  if (input.matchedDefinitionVersion !== undefined) {
    if (workflow.status !== "active") {
      throw new VisualWorkflowDispatchMismatchError("workflow_not_active");
    }
    if (workflow.publishedVersion !== input.matchedDefinitionVersion) {
      throw new VisualWorkflowDispatchMismatchError("workflow_definition_changed");
    }
  }

  if (input.idempotencyKey) {
    const existing = await getVisualWorkflowRunByIdempotencyKey({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      idempotencyKey: input.idempotencyKey,
      dbClient,
    });
    if (existing) {
      return existing;
    }
  }

  const [immutableVersion] =
    input.immutableDefinitionVersion === undefined
      ? []
      : await dbClient
          .select({ definition: schema.visualWorkflowVersions.definition })
          .from(schema.visualWorkflowVersions)
          .where(
            and(
              eq(schema.visualWorkflowVersions.workflowId, input.visualWorkflowId),
              eq(schema.visualWorkflowVersions.organizationId, input.organizationId),
              eq(schema.visualWorkflowVersions.version, input.immutableDefinitionVersion),
            ),
          )
          .limit(1);
  if (input.immutableDefinitionVersion !== undefined && !immutableVersion) {
    throw new Error("visual_workflow_version_not_found");
  }
  const definitionInput =
    input.testDefinition ?? immutableVersion?.definition ?? workflow.publishedDefinition;
  if (!definitionInput) {
    throw new Error("workflow_not_published");
  }
  const runInput = buildVisualWorkflowRunInput({ ...input, definition: definitionInput });
  const runId = randomUUID();
  const [row] = await dbClient
    .insert(schema.visualWorkflowRuns)
    .values({
      id: runId,
      traceId: input.traceId ?? runId,
      parentRunId: input.parentRunId ?? null,
      parentNodeId: input.parentNodeId ?? null,
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      triggerSource: input.triggerSource,
      status: input.status ?? "queued",
      idempotencyKey: input.idempotencyKey ?? null,
      definitionVersion:
        input.immutableDefinitionVersion ??
        (input.testDefinition ? workflow.definitionVersion : workflow.publishedVersion!),
      ...runInput,
    })
    .onConflictDoNothing({
      target: [
        schema.visualWorkflowRuns.organizationId,
        schema.visualWorkflowRuns.visualWorkflowId,
        schema.visualWorkflowRuns.idempotencyKey,
      ],
      where: sql`${schema.visualWorkflowRuns.idempotencyKey} IS NOT NULL`,
    })
    .returning();

  if (!row && input.idempotencyKey) {
    const existing = await getVisualWorkflowRunByIdempotencyKey({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      idempotencyKey: input.idempotencyKey,
      dbClient,
    });
    if (existing) {
      return existing;
    }
  }

  if (!row) {
    throw new Error("failed_to_create_visual_workflow_run");
  }

  if (input.enqueue !== false) {
    await dbClient
      .insert(schema.visualWorkflowOutbox)
      .values({
        runId: row.id,
        organizationId: row.organizationId,
        workflowId: row.visualWorkflowId,
      })
      .onConflictDoNothing();
  }

  if (input.enqueue !== false && !input.testDefinition && (input.mode ?? "live") !== "mock") {
    await enqueueVisualWorkflowRunStartedActivity({
      actorCredentialId: input.activityActor?.actorCredentialId ?? null,
      actorKind: input.activityActor?.actorKind ?? "system",
      actorUserId: input.activityActor?.actorUserId ?? null,
      name: workflow.name,
      organizationId: input.organizationId,
      runId: row.id,
      triggerSource: input.triggerSource,
      visualWorkflowId: workflow.id,
    });
  }

  return serializeRun(row);
}

export type EnqueueVisualWorkflowRunOnceResult = {
  enqueuedNow: boolean;
  scheduleSlotCommitted: boolean;
};

export async function enqueueVisualWorkflowRunOnce(input: {
  runId: string;
  organizationId: string;
  enqueue: () => Promise<void>;
  dbClient?: DatabaseClient;
}): Promise<EnqueueVisualWorkflowRunOnceResult> {
  const dbClient = input.dbClient ?? db;
  const claim = await dbClient.transaction(async (tx) => {
    const [run] = await tx
      .select({
        outputSummary: schema.visualWorkflowRuns.outputSummary,
      })
      .from(schema.visualWorkflowRuns)
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, input.runId),
          eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        ),
      )
      .limit(1)
      .for("update");

    if (!run) {
      throw new Error("visual_workflow_run_not_found");
    }

    if (visualWorkflowRunEnqueueCommitted(run.outputSummary)) {
      return { shouldEnqueue: false, scheduleSlotCommitted: true } as const;
    }

    if (visualWorkflowRunEnqueueInProgress(run.outputSummary)) {
      return { shouldEnqueue: false, scheduleSlotCommitted: false } as const;
    }

    await tx
      .update(schema.visualWorkflowRuns)
      .set({
        outputSummary: {
          ...run.outputSummary,
          executionEnqueuedAt: new Date().toISOString(),
        },
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, input.runId),
          eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
        ),
      );

    return { shouldEnqueue: true, scheduleSlotCommitted: false } as const;
  });

  if (!claim.shouldEnqueue) {
    return {
      enqueuedNow: false,
      scheduleSlotCommitted: claim.scheduleSlotCommitted,
    };
  }

  try {
    await input.enqueue();
    await dbClient
      .update(schema.visualWorkflowOutbox)
      .set({ dispatchedAt: new Date(), leaseExpiresAt: null })
      .where(eq(schema.visualWorkflowOutbox.runId, input.runId));
    await markVisualWorkflowRunEnqueueCommitted({
      runId: input.runId,
      organizationId: input.organizationId,
      dbClient,
    });
    return { enqueuedNow: true, scheduleSlotCommitted: true };
  } catch (error) {
    await clearVisualWorkflowRunEnqueueMarker({
      runId: input.runId,
      organizationId: input.organizationId,
      dbClient,
    });
    throw error;
  }
}

export async function updateVisualWorkflowRun(input: {
  runId: string;
  leaseToken?: string;
  organizationId: string;
  status?: VisualWorkflowRunStatus;
  outputSummary?: Record<string, unknown>;
  error?: Record<string, unknown> | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRunRecord | null> {
  const dbClient = input.dbClient ?? db;
  const [row] = await dbClient
    .update(schema.visualWorkflowRuns)
    .set({
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.outputSummary !== undefined ? { outputSummary: input.outputSummary } : {}),
      ...(input.error !== undefined ? { error: input.error } : {}),
      ...(input.startedAt !== undefined ? { startedAt: input.startedAt } : {}),
      ...(input.completedAt !== undefined ? { completedAt: input.completedAt } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, input.runId),
        ...(input.leaseToken ? [eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken)] : []),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
      ),
    )
    .returning();

  return row ? serializeRun(row) : null;
}

export async function upsertVisualWorkflowNodeRun(input: {
  runId: string;
  leaseToken?: string;
  organizationId: string;
  nodeId: string;
  nodeType: string;
  iteration?: number;
  attempt?: number;
  encryptedOutput?: Record<string, unknown>;
  status: VisualWorkflowNodeRunStatus;
  inputSnapshot?: Record<string, unknown>;
  outputSnapshot?: Record<string, unknown>;
  error?: Record<string, unknown> | null;
  startedAt?: Date | null;
  finishedAt?: Date | null;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowNodeRunRecord> {
  if (input.leaseToken && !input.dbClient)
    return db.transaction(async (tx) => {
      const [run] = await tx
        .select({ id: schema.visualWorkflowRuns.id })
        .from(schema.visualWorkflowRuns)
        .where(
          and(
            eq(schema.visualWorkflowRuns.id, input.runId),
            eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
            eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken!),
          ),
        )
        .for("update");
      if (!run) throw new Error("workflow_lease_lost");
      return upsertVisualWorkflowNodeRun({ ...input, dbClient: tx });
    });
  const dbClient = input.dbClient ?? db;
  const conflictUpdate: Partial<typeof schema.visualWorkflowNodeRuns.$inferInsert> & {
    updatedAt: Date;
  } = {
    status: input.status,
    ...(input.encryptedOutput ? { encryptedOutput: input.encryptedOutput } : {}),
    updatedAt: new Date(),
  };

  if (input.inputSnapshot !== undefined) {
    conflictUpdate.inputSnapshot = input.inputSnapshot;
  }
  if (input.outputSnapshot !== undefined) {
    conflictUpdate.outputSnapshot = input.outputSnapshot;
  }
  if (input.error !== undefined) {
    conflictUpdate.error = input.error;
  }
  if (input.startedAt !== undefined) {
    conflictUpdate.startedAt = input.startedAt;
  }
  if (input.finishedAt !== undefined) {
    conflictUpdate.finishedAt = input.finishedAt;
  }

  const [row] = await dbClient
    .insert(schema.visualWorkflowNodeRuns)
    .values({
      runId: input.runId,
      organizationId: input.organizationId,
      nodeId: input.nodeId,
      nodeType: input.nodeType,
      iteration: input.iteration ?? -1,
      attempt: input.attempt ?? 1,
      encryptedOutput: input.encryptedOutput,
      status: input.status,
      inputSnapshot: input.inputSnapshot ?? {},
      outputSnapshot: input.outputSnapshot ?? {},
      error: input.error ?? null,
      startedAt: input.startedAt ?? null,
      finishedAt: input.finishedAt ?? null,
    })
    .onConflictDoUpdate({
      target: [
        schema.visualWorkflowNodeRuns.runId,
        schema.visualWorkflowNodeRuns.nodeId,
        schema.visualWorkflowNodeRuns.iteration,
        schema.visualWorkflowNodeRuns.attempt,
      ],
      set: conflictUpdate,
    })
    .returning();

  return serializeNodeRun(row);
}

export async function failInFlightVisualWorkflowRun(input: {
  runId: string;
  organizationId: string;
  visualWorkflowId: string;
  message: string;
}): Promise<void> {
  const run = await getVisualWorkflowRunById({
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
    runId: input.runId,
  });

  if (!run || run.status !== "running") {
    return;
  }

  await finishVisualWorkflowRun({
    runId: input.runId,
    organizationId: input.organizationId,
    status: "failed",
    error: { message: input.message },
  });
}

export async function executeVisualWorkflowRun(input: {
  runId: string;
  organizationId: string;
  visualWorkflowId: string;
}): Promise<VisualWorkflowRunExecutionView | null> {
  const claim = await claimVisualWorkflowRunForExecution(input);
  if (!claim) {
    return null;
  }

  if (claim.kind === "already_finished" || claim.kind === "already_running") {
    return { ...claim.run, executionLeaseBusy: claim.kind === "already_running" };
  }

  const run = claim.run;
  const leaseToken = claim.leaseToken;

  const workflow = await getVisualWorkflowById({
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
  });
  if (!workflow) {
    return finishVisualWorkflowRun({
      leaseToken,
      runId: input.runId,
      organizationId: input.organizationId,
      status: "failed",
      error: { message: "visual_workflow_not_found" },
    });
  }

  const [stored] = await db
    .select()
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, run.id),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  let payload = stored?.encryptedPayload
    ? (decryptWorkflowPayload(stored.encryptedPayload) as Record<string, unknown>)
    : run.inputSnapshot;
  let retryResume = parseRetryResumeState(payload.retryBackoff);
  const waitResume = parseWaitResumeState(payload.waitResume);
  const mergeResume = parseMergeResumeState(payload.mergeResume);
  const subworkflowResume = parseSubworkflowResumeState(payload.subworkflowResume);
  const subworkflowPausedMs = parseSubworkflowPausedMs(payload.subworkflowPausedMs);
  if (retryResume?.wakeAt && !isRetryWakePending(retryResume)) {
    const { wakeAt: _wakeAt, ...withoutWake } = retryResume;
    retryResume = withoutWake;
    payload = { ...payload, retryBackoff: withoutWake };
    await db
      .update(schema.visualWorkflowRuns)
      .set({
        encryptedPayload: encryptWorkflowPayload(payload),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, run.id),
          eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
          eq(schema.visualWorkflowRuns.leaseToken, leaseToken),
        ),
      );
  }
  const definition = resolveRunDefinition({ run: { ...run, inputSnapshot: payload }, workflow });
  if (!definition)
    return finishVisualWorkflowRun({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      status: "failed",
      error: {
        code: "visual_workflow_definition_snapshot_missing",
        message: "visual_workflow_definition_snapshot_missing",
      },
    });
  if (payload.executionPlanVersion !== EXECUTION_PLAN_VERSION)
    return finishVisualWorkflowRun({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      status: "failed",
      error: { code: "invalid_definition", message: "Recreate this workflow using schema v2." },
    });
  if (stored?.cancelRequestedAt) {
    return updateVisualWorkflowRun({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      status: "cancelled",
      completedAt: new Date(),
    });
  }
  if (
    hasWorkflowRunExceededDeadline({
      startedAt: run.startedAt,
      nowMs: Date.now(),
      timeoutMs: WORKFLOW_LIMITS.runTimeoutMs,
      pausedMs: subworkflowPausedMs,
      hasDurableResume: Boolean(waitResume || mergeResume || subworkflowResume),
    })
  )
    return finishVisualWorkflowRun({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      status: "failed",
      error: { code: "execution_limit", message: "Run deadline exceeded." },
    });
  if (isRetryWakePending(retryResume)) {
    const wakeAt = retryResume!.wakeAt!;
    await db
      .update(schema.visualWorkflowRuns)
      .set({ leaseExpiresAt: new Date(wakeAt) })
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, run.id),
          eq(schema.visualWorkflowRuns.leaseToken, leaseToken),
        ),
      );
    const current = await getVisualWorkflowRunById({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      runId: run.id,
    });
    return current ? { ...current, executionPausedUntil: wakeAt, executionLeaseBusy: false } : null;
  }
  const { executeDurableWorkflowSlice } = await import("./runtime/durable-slice");
  const wakeDecision = resolveDurableWaitMergeWake({ waitResume, mergeResume });
  if (wakeDecision.action === "sleep") {
    const wakeAt = wakeDecision.wakeAt;

    await db
      .update(schema.visualWorkflowRuns)
      .set({
        leaseExpiresAt: new Date(wakeAt),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, run.id),
          eq(schema.visualWorkflowRuns.leaseToken, leaseToken),
        ),
      );

    const current = await getVisualWorkflowRunById({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      runId: run.id,
    });

    return current
      ? {
          ...current,
          executionPausedUntil: wakeAt,
          executionLeaseBusy: false,
        }
      : null;
  }
  const result = await executeDurableWorkflowSlice({
    leaseToken,
    run,
    definition,
    payload,
    organizationId: input.organizationId,
  }).catch(async (error: unknown) => {
    if (error instanceof Error && error.message === "workflow_lease_lost") throw error;
    logger.error(
      {
        error,
        runId: run.id,
        visualWorkflowId: input.visualWorkflowId,
      },
      "visual workflow recovery failed",
    );
    await updateVisualWorkflowRun({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      status: "needs_attention",
      completedAt: new Date(),
      error: {
        code: "recovery_failed",
        message:
          "Execution could not be recovered. Check credentials and provider delivery before retrying.",
      },
    });
    return null;
  });
  if (!result)
    return getVisualWorkflowRunById({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      runId: run.id,
    });
  const yieldedSubworkflowRunId =
    !result.ok &&
    result.error.code === "yield_execution" &&
    typeof result.error.subworkflowRunId === "string"
      ? result.error.subworkflowRunId
      : null;
  if (subworkflowResume && yieldedSubworkflowRunId !== subworkflowResume.childRunId) {
    const waitingSince = Date.parse(subworkflowResume.waitingSince);
    const additionalPausedMs = Number.isFinite(waitingSince)
      ? Math.max(0, Date.now() - waitingSince)
      : 0;
    const {
      subworkflowResume: _removedSubworkflowResume,
      subworkflowPausedMs: _previousPausedMs,
      ...payloadWithoutSubworkflowResume
    } = payload;
    payload = {
      ...payloadWithoutSubworkflowResume,
      subworkflowPausedMs: subworkflowPausedMs + additionalPausedMs,
    };
    await db
      .update(schema.visualWorkflowRuns)
      .set({ encryptedPayload: encryptWorkflowPayload(payload), updatedAt: new Date() })
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, run.id),
          eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
          eq(schema.visualWorkflowRuns.leaseToken, leaseToken),
        ),
      );
  }
  if (
    waitResume &&
    (result.ok || result.error.code !== "wait_suspended") &&
    waitResumeSettledInNodeResults(waitResume, result.nodeResults)
  ) {
    payload = await clearRunWaitResume({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      payload,
    });
  }
  if (
    mergeResume &&
    (result.ok || result.error.code !== "merge_suspended") &&
    mergeResumeSettledInNodeResults(mergeResume, result.nodeResults)
  ) {
    payload = await clearRunMergeResume({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      payload,
    });
  }
  if (!result.ok && result.error.code === "wait_suspended") {
    const resume = parseWaitResumeState(result.error);
    const pendingMergeResume = parseMergeResumeState(result.error.mergeResume);

    if (!resume) {
      return finishVisualWorkflowRun({
        leaseToken,
        runId: run.id,
        organizationId: input.organizationId,
        status: "failed",
        error: {
          code: "invalid_wait",
          message: "Wait node returned an invalid resume state.",
          failedNodeId: result.failedNodeId,
        },
        outputSummaryPatch: {
          nodeResults: result.nodeResults,
        },
      });
    }

    await persistRunWaitResume({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      payload,
      resume,
      mergeResume: pendingMergeResume,
    });

    const current = await getVisualWorkflowRunById({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      runId: run.id,
    });

    return current
      ? {
          ...current,
          executionPausedUntil:
            pendingMergeResume && Date.parse(pendingMergeResume.wakeAt) < Date.parse(resume.wakeAt)
              ? pendingMergeResume.wakeAt
              : resume.wakeAt,
          executionLeaseBusy: false,
        }
      : null;
  }
  if (!result.ok && result.error.code === "merge_suspended") {
    const resume = parseMergeResumeState(result.error);
    if (!resume) {
      return finishVisualWorkflowRun({
        leaseToken,
        runId: run.id,
        organizationId: input.organizationId,
        status: "failed",
        error: { code: "invalid_merge", message: "Merge returned invalid resume state." },
        outputSummaryPatch: { nodeResults: result.nodeResults },
      });
    }
    await persistRunMergeResume({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      payload,
      resume,
    });
    const current = await getVisualWorkflowRunById({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      runId: run.id,
    });
    return current
      ? { ...current, executionPausedUntil: resume.wakeAt, executionLeaseBusy: false }
      : null;
  }
  if (!result.ok && result.error.code === "retry_backoff") {
    const wakeAt =
      typeof result.error.wakeAt === "string"
        ? result.error.wakeAt
        : new Date(Date.now() + 30_001).toISOString();
    const resume: RetryResumeState = {
      retryNodeId: typeof result.error.retryNodeId === "string" ? result.error.retryNodeId : "",
      wakeAt,
      nextAttempt: Number(result.error.nextAttempt ?? 1),
    };
    await persistRunRetryResume({
      leaseToken,
      runId: run.id,
      organizationId: input.organizationId,
      payload,
      resume,
    });
    const current = await getVisualWorkflowRunById({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      runId: run.id,
    });
    return current ? { ...current, executionPausedUntil: wakeAt, executionLeaseBusy: false } : null;
  }

  if (!result.ok && result.error.code === "yield_execution") {
    const resume = retryResumeFromError(result.error);
    if (resume) {
      await persistRunRetryResume({
        leaseToken,
        runId: run.id,
        organizationId: input.organizationId,
        payload,
        resume,
      });
    } else {
      const wakeAt =
        typeof result.error.wakeAt === "string" && Number.isFinite(Date.parse(result.error.wakeAt))
          ? new Date(result.error.wakeAt)
          : null;
      if (yieldedSubworkflowRunId) {
        payload = {
          ...payload,
          subworkflowResume:
            subworkflowResume?.childRunId === yieldedSubworkflowRunId
              ? subworkflowResume
              : { childRunId: yieldedSubworkflowRunId, waitingSince: new Date().toISOString() },
        };
      }
      await db
        .update(schema.visualWorkflowRuns)
        .set({
          leaseExpiresAt: wakeAt,
          ...(yieldedSubworkflowRunId ? { encryptedPayload: encryptWorkflowPayload(payload) } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.visualWorkflowRuns.id, run.id),
            eq(schema.visualWorkflowRuns.leaseToken, leaseToken),
          ),
        );
    }
    return getVisualWorkflowRunById({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      runId: run.id,
    });
  }
  if (!result.ok && ["needs_attention", "cancelled"].includes(String(result.error.code)))
    return result.error.code === "cancelled" && result.error.terminal === true
      ? finishVisualWorkflowRun({
          leaseToken,
          runId: run.id,
          organizationId: input.organizationId,
          status: "cancelled",
          error: result.error,
          outputSummaryPatch: {
            nodeResults: result.nodeResults,
            terminal: {
              kind: "cancelled",
              nodeId: result.failedNodeId,
              reason: result.error.message,
            },
          },
        })
      : updateVisualWorkflowRun({
          leaseToken,
          runId: run.id,
          organizationId: input.organizationId,
          status: result.error.code as "needs_attention" | "cancelled",
          error: result.error,
          completedAt: new Date(),
        });

  if (!result.ok) {
    return finishVisualWorkflowRun({
      leaseToken,
      runId: input.runId,
      organizationId: input.organizationId,
      status: "failed",
      error: {
        ...result.error,
        failedNodeId: result.failedNodeId,
      },
      outputSummaryPatch: {
        nodeResults: result.nodeResults,
        ...(result.error.terminal === true
          ? {
              terminal: {
                kind: "failed",
                nodeId: result.failedNodeId,
                errorCode: result.error.code,
                message: result.error.message,
              },
            }
          : {}),
      },
    });
  }

  if (
    payload.retryBackoff ||
    payload.waitResume ||
    payload.mergeResume ||
    payload.subworkflowResume ||
    payload.subworkflowPausedMs
  ) {
    const {
      retryBackoff: _removedRetry,
      waitResume: _removedWait,
      mergeResume: _removedMerge,
      subworkflowResume: _removedSubworkflowResume,
      subworkflowPausedMs: _removedSubworkflowPausedMs,
      ...payloadWithoutResume
    } = payload;

    await db
      .update(schema.visualWorkflowRuns)
      .set({
        encryptedPayload: encryptWorkflowPayload(payloadWithoutResume),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, run.id),
          eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
          eq(schema.visualWorkflowRuns.leaseToken, leaseToken),
        ),
      );
  }

  return finishVisualWorkflowRun({
    leaseToken,
    runId: input.runId,
    organizationId: input.organizationId,
    status: "succeeded",
    outputSummaryPatch: {
      nodeResults: result.nodeResults,
      ...(result.terminal ? { terminal: result.terminal } : {}),
      ...(result.terminal?.kind === "returned" ? { returnedOutputs: result.terminal.outputs } : {}),
    },
  });
}

export async function dispatchManualVisualWorkflowRun(input: {
  activityActor?: {
    actorCredentialId: string | null;
    actorKind: ActivityActorKind;
    actorUserId: string | null;
  };
  organizationId: string;
  visualWorkflowId: string;
  idempotencyKey: string;
  inputSnapshot?: Record<string, unknown>;
  queue?: import("@/lib/workflow/types").VisualWorkflowExecutionQueue;
}): Promise<{ runId: string; enqueued: boolean } | null> {
  const workflow = await getVisualWorkflowById({
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
  });
  if (!workflow) {
    return null;
  }

  const { buildVisualWorkflowManualIdempotencyKey } = await import("./dispatch/idempotency");
  const persistedIdempotencyKey = buildVisualWorkflowManualIdempotencyKey({
    visualWorkflowId: input.visualWorkflowId,
    definitionVersion: workflow.publishedVersion ?? workflow.definitionVersion,
    idempotencyKey: input.idempotencyKey,
  });

  const run = await createVisualWorkflowRun({
    activityActor: input.activityActor,
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
    triggerSource: "manual",
    idempotencyKey: persistedIdempotencyKey,
    inputSnapshot: input.inputSnapshot,
  });

  const { createVisualWorkflowExecutionQueue } = await import("@/workflows/adapters");
  const queue = input.queue ?? createVisualWorkflowExecutionQueue();
  const enqueueResult = await enqueueVisualWorkflowRunOnce({
    runId: run.id,
    organizationId: input.organizationId,
    enqueue: async () => {
      await queue.enqueue({
        visualWorkflowRunId: run.id,
        visualWorkflowId: input.visualWorkflowId,
        organizationId: input.organizationId,
      });
    },
  });

  return { runId: run.id, enqueued: enqueueResult.enqueuedNow };
}
