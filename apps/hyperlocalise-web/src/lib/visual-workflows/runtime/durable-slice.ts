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
import { and, eq, asc } from "drizzle-orm";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";
import { runVisualWorkflowV3Interpreter } from "./interpreter-v3";
import { executeVisualWorkflowNode } from "./execute-node";
import { createMockWorkflowExecutor } from "./mock-executor";
import {
  encryptWorkflowPayload,
  decryptWorkflowPayload,
  resolveWorkflowCredential,
} from "../workflow-credentials";
import { redactWorkflowSnapshot, collectWorkflowSecrets } from "./snapshots";
import { resolveSelectedNodeCredentials } from "./resolve-node-credentials";
import { upsertVisualWorkflowNodeRun } from "../visual-workflow-runs";
import type { VisualWorkflowV3Definition } from "../schema/types";
import type { VisualWorkflowRunRecord } from "../visual-workflow-run-types";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
import { WORKFLOW_LIMITS } from "./limits";
import {
  buildVisualWorkflowNodeIdempotencyKey,
  collectRetryBodyNodeIds,
  collectRetryBodyNodeIdsForRetryNode,
  findRetryNodeForBodyNodeId,
  isRepeatableJobUpdate,
  isRepeatableVisualWorkflowAction,
  shouldReuseCompletedNodeRun,
} from "../validation/retry-idempotency";
import { isLogicRetryConfig } from "../schema/retry-policy";
import { parseRetryResumeState } from "./retry-delay";
import { parseWaitResumeState } from "./wait-schedule";
import { parseMergeResumeState } from "./merge-timeout";
import { resolveActiveWaitConditionProbeNodeIds } from "./wait-condition-probes";
import { createSerialAsyncQueue } from "./serial-async-queue";
import {
  shouldReuseDurableExecution,
  shouldReuseTryCatchBodyFailure,
} from "./durable-execution-reuse";
import {
  computeTryCatchBodyNodeIdsFromV3Edges,
  computeTryCatchCatchNodeIdsFromV3Edges,
  computeTryCatchSuccessNodeIdsFromV3Edges,
} from "../editor/for-each-body-membership";
import { executeSubworkflowNode } from "./execute-subworkflow-node";
import { shouldStopAutomaticNodeRetry } from "./subworkflow-resume";
import { executeHumanApprovalNode } from "./execute-human-approval-node";

const logger = createLogger("visual-workflow-node");

export async function executeDurableWorkflowSlice(input: {
  run: VisualWorkflowRunRecord;
  leaseToken: string;
  definition: VisualWorkflowV3Definition;
  payload: Record<string, unknown>;
  organizationId: string;
}) {
  const records = await db
    .select()
    .from(schema.visualWorkflowNodeRuns)
    .where(
      and(
        eq(schema.visualWorkflowNodeRuns.runId, input.run.id),
        eq(schema.visualWorkflowNodeRuns.organizationId, input.organizationId),
      ),
    )
    .orderBy(asc(schema.visualWorkflowNodeRuns.attempt));
  const key = (id: string, iteration = -1) => JSON.stringify([id, iteration]);
  const retryBodyNodeIds = collectRetryBodyNodeIds(input.definition);
  // Catch and Success failures may be held while Finally suspends. Reuse those
  // persisted failures on the next slice so the action is not executed again
  // and the original terminal result is not lost.
  const reusableTryCatchFailureNodeIds = new Set(
    input.definition.nodes
      .filter((node) => node.type === "logic.try_catch")
      .flatMap((node) => [
        ...computeTryCatchBodyNodeIdsFromV3Edges(node.id, input.definition.edges),
        ...computeTryCatchCatchNodeIdsFromV3Edges(node.id, input.definition.edges),
        ...computeTryCatchSuccessNodeIdsFromV3Edges(node.id, input.definition.edges),
      ]),
  );
  const retryBackoff = parseRetryResumeState(input.payload.retryBackoff);
  const waitResume = parseWaitResumeState(input.payload.waitResume);
  const mergeResume = parseMergeResumeState(input.payload.mergeResume);
  const waitConditionProbeNodeIds = resolveActiveWaitConditionProbeNodeIds({
    definition: input.definition,
    waitResume,
    nodeRuns: records,
  });
  const resumeAttempt = retryBackoff?.nextAttempt ?? null;
  const resumedRetryBodyNodeIds =
    retryBackoff != null
      ? collectRetryBodyNodeIdsForRetryNode(input.definition, retryBackoff.retryNodeId)
      : new Set<string>();
  const completed = new Map(
    records.flatMap((record) => {
      if (
        !record.encryptedOutput ||
        waitConditionProbeNodeIds.has(record.nodeId) ||
        !["succeeded", "handled_error", "failed"].includes(record.status) ||
        !shouldReuseCompletedNodeRun({
          nodeId: record.nodeId,
          retryRegionAttempt: record.iteration,
          resumedRetryBodyNodeIds,
          resumeAttempt,
        })
      ) {
        return [];
      }

      const execution = decryptWorkflowPayload(
        record.encryptedOutput,
      ) as VisualWorkflowNodeExecutionResult;
      if (
        !shouldReuseDurableExecution(record.status, execution) &&
        !(
          reusableTryCatchFailureNodeIds.has(record.nodeId) &&
          shouldReuseTryCatchBodyFailure(record.status, execution)
        )
      )
        return [];

      return [[key(record.nodeId, record.iteration), execution] as const];
    }),
  );
  const pending = new Map<string, VisualWorkflowNodeExecutionResult>();
  const inputs = new Map<string, Record<string, unknown>>();
  const attempts = new Map<string, number>();
  const secrets = collectWorkflowSecrets(input.payload);
  const credentials = new Map<string, string>();
  for (const result of completed.values())
    if (result.ok) secrets.push(...collectWorkflowSecrets(result.output));
  let externalExecuted = false;
  const mock = createMockWorkflowExecutor(
    (input.payload.mockOutputs as Record<string, Record<string, unknown>>) ?? {},
    (input.payload.mockFailures as Record<string, { code?: string; message?: string }>) ?? {},
  );
  // A test run calls out only for the steps it lists; every other step uses its test data.
  const realTestNodeIds = new Set(
    Array.isArray(input.payload.realNodeIds) ? (input.payload.realNodeIds as string[]) : [],
  );
  const runsForReal = (nodeId: string) => input.run.mode !== "mock" || realTestNodeIds.has(nodeId);
  const controller = new AbortController();
  const isCancelled = async () => {
    const [run] = await db
      .select({
        cancel: schema.visualWorkflowRuns.cancelRequestedAt,
        leaseToken: schema.visualWorkflowRuns.leaseToken,
      })
      .from(schema.visualWorkflowRuns)
      .where(eq(schema.visualWorkflowRuns.id, input.run.id));
    if (run?.leaseToken !== input.leaseToken) throw new Error("workflow_lease_lost");
    if (run?.cancel) controller.abort();
    return Boolean(run?.cancel);
  };
  const timer = setInterval(() => {
    void isCancelled().catch(() => controller.abort());
  }, 1000);
  const renewLease = async () => {
    const [renewed] = await db
      .update(schema.visualWorkflowRuns)
      .set({ leaseExpiresAt: new Date(Date.now() + WORKFLOW_LIMITS.leaseMs) })
      .where(
        and(
          eq(schema.visualWorkflowRuns.id, input.run.id),
          eq(schema.visualWorkflowRuns.leaseToken, input.leaseToken),
          eq(schema.visualWorkflowRuns.status, "running"),
        ),
      )
      .returning({ id: schema.visualWorkflowRuns.id });
    if (!renewed) controller.abort();
  };
  const leaseRenewals = createSerialAsyncQueue();
  const leaseTimer = setInterval(() => {
    leaseRenewals.enqueue(renewLease, (error: unknown) =>
      logger.warn({ error, runId: input.run.id }, "visual workflow lease renewal failed"),
    );
  }, WORKFLOW_LIMITS.leaseRenewIntervalMs);
  try {
    const result = await runVisualWorkflowV3Interpreter({
      definition: input.definition,
      organizationId: input.organizationId,
      triggerInput: {
        triggeredAt: input.run.createdAt,
        scheduledRunAt: input.run.createdAt,
        ...Object.fromEntries(
          Object.entries(input.payload).filter(
            ([name]) =>
              ![
                "definitionSnapshot",
                "mockOutputs",
                "mockFailures",
                "realNodeIds",
                "triggeredAt",
                "executionPlanVersion",
                "retryBackoff",
                "waitResume",
                "mergeResume",
                "subworkflowResume",
                "subworkflowPausedMs",
              ].includes(name),
          ),
        ),
      },
      signal: controller.signal,
      shouldCancel: isCancelled,
      mockMode: input.run.mode === "mock",
      retryBackoff: retryBackoff ?? null,
      waitResume,
      mergeResume,
      executeNode: async (args) => {
        const id = key(args.node.id, args.iteration);
        const isExternal =
          args.node.type.startsWith("action.") ||
          args.node.type === "ai.agent" ||
          args.node.type === "ai.decide" ||
          args.node.type === "flow.call_workflow" ||
          args.node.type === "flow.human_approval";
        // Condition probes must all refresh in the same slice before the wait
        // re-evaluates; they must not consume the single post-wait external slot.
        const isWaitConditionProbe = waitConditionProbeNodeIds.has(args.node.id);
        if (
          args.node.type !== "logic.for_each" &&
          args.node.type !== "logic.array_transform" &&
          args.node.type !== "logic.retry" &&
          completed.has(id)
        )
          return completed.get(id)!;
        // Wait / Merge nodes are scheduled by the interpreter; the durable layer
        // only supplies cached completions from prior slices.
        if (args.node.type === "flow.wait" || args.node.type === "logic.merge") {
          return {
            ok: false,
            error: {
              code: args.node.type === "flow.wait" ? "wait_evaluate" : "merge_evaluate",
              message:
                args.node.type === "flow.wait"
                  ? "Wait schedule must be evaluated by the interpreter."
                  : "Merge settlement must be evaluated by the interpreter.",
            },
          };
        }
        if (isExternal && externalExecuted && !isWaitConditionProbe)
          return {
            ok: false,
            error: { code: "yield_execution", message: "Continue in the next durable step." },
          };
        const previous = records
          .filter((record) => key(record.nodeId, record.iteration) === id)
          .at(-1);
        const safe =
          args.node.config.kind === "flow.call_workflow" ||
          args.node.config.kind === "flow.human_approval" ||
          isRepeatableVisualWorkflowAction(args.node.type) ||
          isRepeatableJobUpdate(args.node.config) ||
          (args.node.config.kind === "action.http" &&
            (args.node.config.method === "GET" || Boolean(args.node.config.idempotencyHeader)));
        const real = runsForReal(args.node.id);
        if (isExternal && previous?.status === "running" && real && !safe)
          return {
            ok: false,
            error: {
              code: "needs_attention",
              message:
                "The previous action outcome is unknown. Inspect the provider before retrying.",
            },
          };
        if (isExternal && !isWaitConditionProbe) externalExecuted = true;
        let config = { ...args.node.config } as Record<string, unknown>;
        if (real) {
          const resolvedSecrets = await resolveSelectedNodeCredentials({
            organizationId: input.organizationId,
            node: args.node,
            cache: credentials,
            resolve: resolveWorkflowCredential,
          });
          if (!resolvedSecrets.ok) {
            return { ok: false, error: resolvedSecrets.error };
          }
          config = resolvedSecrets.value.config;
          secrets.push(...resolvedSecrets.value.secrets);
        }
        inputs.set(id, { config });
        const inRetryBody = retryBodyNodeIds.has(args.node.id);
        const resolved = {
          ...args,
          secrets,
          node: { ...args.node, config: config as typeof args.node.config },
          inputsResolved: true,
          visualWorkflowId: input.run.visualWorkflowId,
          visualWorkflowRunId: input.run.id,
          idempotencyKey: buildVisualWorkflowNodeIdempotencyKey({
            runId: input.run.id,
            nodeId: args.node.id,
            iteration: args.iteration,
            inRetryBody,
            node: args.node,
          }),
        };
        const resumesSameAttempt =
          previous?.error?.code === "yield_execution" ||
          (args.node.config.kind === "flow.human_approval" && previous?.status === "running");

        const firstAttempt = resumesSameAttempt
          ? (previous?.attempt ?? 1)
          : (previous?.attempt ?? 0) + 1;
        const currentAttempts = records.filter(
          (record) =>
            key(record.nodeId, record.iteration) === id &&
            (!input.run.startedAt || record.createdAt.getTime() >= Date.parse(input.run.startedAt)),
        ).length;
        const retryParent = findRetryNodeForBodyNodeId(input.definition, args.node.id);
        const duplicateRiskAcknowledged =
          inRetryBody &&
          retryParent?.config.kind === "logic.retry" &&
          isLogicRetryConfig(retryParent.config) &&
          retryParent.config.acknowledgeDuplicateRisk;
        const maxAttempts =
          inRetryBody || !real
            ? 1
            : safe
              ? Math.max(0, WORKFLOW_LIMITS.attempts - currentAttempts)
              : 1;
        let execution: VisualWorkflowNodeExecutionResult = {
          ok: false,
          error: { message: "Execution did not start." },
        };
        for (let offset = 0; offset < maxAttempts; offset++) {
          const attempt = firstAttempt + offset;
          attempts.set(id, attempt);
          let runningNodeRunId: string | null = null;

          if (isExternal) {
            const runningNodeRun = await upsertVisualWorkflowNodeRun({
              leaseToken: input.leaseToken,
              runId: input.run.id,
              organizationId: input.organizationId,
              nodeId: args.node.id,
              nodeType: args.node.type,
              iteration: args.iteration,
              attempt,
              status: "running",
              inputSnapshot:
                resolved.node.config.kind === "flow.human_approval"
                  ? {
                      config: {
                        ...config,
                        prompt: "[redacted]",
                        ...(config.artifactReference ? { artifactReference: "[redacted]" } : {}),
                        ...(config.jobReference ? { jobReference: "[redacted]" } : {}),
                      },
                    }
                  : (redactWorkflowSnapshot({ config }, secrets) as Record<string, unknown>),
              startedAt: new Date(),
            });

            runningNodeRunId = runningNodeRun.id;
          }
          try {
            execution = !real
              ? await mock(resolved)
              : resolved.node.config.kind === "flow.human_approval"
                ? runningNodeRunId
                  ? await executeHumanApprovalNode({
                      node: resolved.node,
                      organizationId: input.organizationId,
                      runId: input.run.id,
                      nodeRunId: runningNodeRunId,
                      visualWorkflowId: input.run.visualWorkflowId,
                    })
                  : {
                      ok: false,
                      error: {
                        code: "approval_node_run_missing",
                        message: "The Human Approval node run was not created.",
                      },
                    }
                : resolved.node.config.kind === "flow.call_workflow"
                  ? await executeSubworkflowNode({
                      node: resolved.node,
                      organizationId: input.organizationId,
                      parentRunId: input.run.id,
                      traceId: input.run.traceId,
                      iteration: args.iteration,
                      attempt,
                    })
                  : await executeVisualWorkflowNode(resolved);
          } catch (error) {
            if (!controller.signal.aborted)
              logger.error(
                {
                  runId: input.run.id,
                  nodeId: args.node.id,
                  nodeType: args.node.type,
                  iteration: args.iteration ?? -1,
                  attempt,
                  ...safeErrorLogFields(error),
                },
                "visual workflow node threw",
              );
            execution = {
              ok: false,
              error: {
                code:
                  isExternal && !safe && !duplicateRiskAcknowledged
                    ? "needs_attention"
                    : "node_execution_failed",
                message: "Execution failed. Check the action configuration and provider.",
              },
            };
          }
          if (controller.signal.aborted)
            return { ok: false, error: { code: "cancelled", message: "Run cancelled." } };
          if (execution.ok) break;
          if (shouldStopAutomaticNodeRetry({ execution, offset, maxAttempts })) break;
          await upsertVisualWorkflowNodeRun({
            leaseToken: input.leaseToken,
            runId: input.run.id,
            organizationId: input.organizationId,
            nodeId: args.node.id,
            nodeType: args.node.type,
            iteration: args.iteration,
            attempt,
            status: "failed",
            error: redactWorkflowSnapshot(execution.error, secrets) as Record<string, unknown>,
            finishedAt: new Date(),
          });
          await new Promise<void>((resolve) => setTimeout(resolve, 1000 * 2 ** offset));
        }
        if (
          !execution.ok &&
          !safe &&
          !duplicateRiskAcknowledged &&
          real &&
          ["http_request_failed", "slack_send_failed", "email_send_failed", "http_error"].includes(
            execution.error.code ?? "",
          )
        )
          execution = {
            ok: false,
            error: {
              code: "needs_attention",
              message: "Delivery could not be confirmed. Inspect the provider before retrying.",
            },
          };
        if (execution.ok) secrets.push(...collectWorkflowSecrets(execution.output));
        pending.set(id, execution);
        logger.info(
          {
            runId: input.run.id,
            nodeId: args.node.id,
            iteration: args.iteration ?? -1,
            attempt: attempts.get(id),
            outcome: execution.ok ? "succeeded" : (execution.error.code ?? "failed"),
          },
          "visual workflow node completed",
        );
        return execution;
      },
      onNodeException: (error, node) => {
        if (controller.signal.aborted) return;
        logger.error(
          { runId: input.run.id, ...node, ...safeErrorLogFields(error) },
          "visual workflow node threw outside its execution",
        );
      },
      onNodeUpdate: async (update) => {
        const id = key(update.nodeId, update.iteration);
        if (
          completed.has(id) &&
          update.nodeType !== "logic.for_each" &&
          update.nodeType !== "logic.array_transform" &&
          update.nodeType !== "logic.retry"
        )
          return;
        if (update.status === "running") {
          inputs.set(id, update.inputSnapshot ?? {});
          return;
        }
        const execution = pending.get(id);
        const interpreterExecution =
          (update.nodeType === "flow.wait" ||
            update.nodeType === "logic.merge" ||
            update.nodeType === "logic.try_catch") &&
          update.status === "succeeded" &&
          update.outputSnapshot
            ? ({ ok: true, output: update.outputSnapshot } as VisualWorkflowNodeExecutionResult)
            : null;
        const recorded = interpreterExecution ?? execution;
        await upsertVisualWorkflowNodeRun({
          leaseToken: input.leaseToken,
          runId: input.run.id,
          organizationId: input.organizationId,
          nodeId: update.nodeId,
          nodeType: update.nodeType,
          iteration: update.iteration,
          attempt: attempts.get(id) ?? 1,
          status: update.status,
          inputSnapshot: redactWorkflowSnapshot(inputs.get(id) ?? {}, secrets) as Record<
            string,
            unknown
          >,
          outputSnapshot: redactWorkflowSnapshot(update.outputSnapshot ?? {}, secrets) as Record<
            string,
            unknown
          >,
          error: redactWorkflowSnapshot(update.error ?? null, secrets) as Record<
            string,
            unknown
          > | null,
          encryptedOutput: recorded ? encryptWorkflowPayload(recorded) : undefined,
          finishedAt: new Date(),
        });
      },
    });
    // Only redacted inspection data leaves the durable execution boundary.
    const nodeResults = redactWorkflowSnapshot(
      result.nodeResults,
      secrets,
    ) as typeof result.nodeResults;
    if (!result.ok)
      return {
        ...result,
        nodeResults,
        error: redactWorkflowSnapshot(result.error, secrets) as typeof result.error,
      };
    return {
      ...result,
      nodeResults,
      ...(result.terminal
        ? {
            terminal: redactWorkflowSnapshot(result.terminal, secrets) as typeof result.terminal,
          }
        : {}),
    };
  } finally {
    clearInterval(timer);
    clearInterval(leaseTimer);
    await leaseRenewals.drain();
  }
}
