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
import { randomUUID } from "node:crypto";

import { AiFeaturesRequiredError, ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import {
  completeAndTrackBillableUsage,
  formatUsageControlError,
  reserveUsageEvent,
  trackAiCreditUsageInAutumn,
  recordMeterOnlyAiUsage,
  usageFeatureIds,
  type AiTokenUsage,
  type ModelTokenUsage,
} from "@/lib/billing/usage-control";
import type { AiMeterUsage, AiTokenLineItemId } from "@/lib/billing/ai-usage-meter";
import { MAX_COMBINED_PROMPT_TOKENS, promptTokens } from "@/lib/billing/ai-usage-meter";
import type { AiCreditCredentialSource } from "@/lib/billing/managed-ai-credit";
import { serializeErrorForLog } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { hyperlocaliseManagedGatewayModelId } from "@/lib/providers/language-model";

export type AgentRuntimeUsageDimensions = Record<string, string | number | boolean | null>;

function logAgentRuntimeUsageError(message: string, input: Record<string, unknown>) {
  console.error(`[agent-runtime-usage] ${message}`, input);
}

function normalizeAiSdkTokenUsage(usage: unknown): AiTokenUsage | null {
  if (!usage || typeof usage !== "object") {
    return null;
  }

  const raw = usage as {
    inputTokens?: unknown;
    inputTokenDetails?: {
      noCacheTokens?: unknown;
      cacheReadTokens?: unknown;
      cacheWriteTokens?: unknown;
    };
    outputTokens?: unknown;
    outputTokenDetails?: {
      textTokens?: unknown;
      reasoningTokens?: unknown;
    };
    totalTokens?: unknown;
  };
  const totalInputTokens = typeof raw.inputTokens === "number" ? raw.inputTokens : 0;
  const cacheReadTokens =
    typeof raw.inputTokenDetails?.cacheReadTokens === "number"
      ? raw.inputTokenDetails.cacheReadTokens
      : 0;
  const cacheWriteTokens =
    typeof raw.inputTokenDetails?.cacheWriteTokens === "number"
      ? raw.inputTokenDetails.cacheWriteTokens
      : 0;
  const inputTokens =
    typeof raw.inputTokenDetails?.noCacheTokens === "number"
      ? raw.inputTokenDetails.noCacheTokens
      : Math.max(0, totalInputTokens - cacheReadTokens - cacheWriteTokens);
  const reasoningTokens =
    typeof raw.outputTokenDetails?.reasoningTokens === "number"
      ? raw.outputTokenDetails.reasoningTokens
      : 0;
  const totalOutputTokens = typeof raw.outputTokens === "number" ? raw.outputTokens : 0;
  const outputTokens =
    typeof raw.outputTokenDetails?.textTokens === "number"
      ? raw.outputTokenDetails.textTokens
      : Math.max(0, totalOutputTokens - reasoningTokens);
  const totalTokens =
    typeof raw.totalTokens === "number"
      ? raw.totalTokens
      : inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens + reasoningTokens;

  if (totalTokens <= 0) {
    return null;
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    ...(cacheReadTokens > 0 ? { cacheReadTokens } : {}),
    ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
    ...(reasoningTokens > 0 ? { reasoningTokens } : {}),
  };
}

function hasLongPrompt(call: AiTokenUsage) {
  return promptTokens(call) > MAX_COMBINED_PROMPT_TOKENS;
}

/** Marks usage as coming from one model call, so that the meter never splits a long prompt. */
export function singleCallTokenUsage(call: AiTokenUsage): AiTokenUsage {
  return hasLongPrompt(call) ? { ...call, longCalls: [call] } : call;
}

/**
 * The usage of one model call. For an agent or a tool loop, whose usage adds up several calls, use
 * `extractGenerateResultTokenUsage`.
 */
export function extractAiSdkTokenUsage(usage: unknown): AiTokenUsage | null {
  const call = normalizeAiSdkTokenUsage(usage);
  return call && singleCallTokenUsage(call);
}

/**
 * Prefer AI SDK 7 `usage`, then its deprecated `totalUsage` alias. Both add up every step, so the
 * steps tell which single calls had a long prompt.
 */
export function extractGenerateResultTokenUsage(result: {
  totalUsage?: unknown;
  usage?: unknown;
  steps?: readonly { usage?: unknown }[];
}): AiTokenUsage | null {
  const tokenUsage =
    normalizeAiSdkTokenUsage(result.usage) ?? normalizeAiSdkTokenUsage(result.totalUsage);
  const longCalls = (Array.isArray(result.steps) ? result.steps : [])
    .map((step: { usage?: unknown }) => normalizeAiSdkTokenUsage(step.usage))
    .filter((call) => call !== null)
    .filter(hasLongPrompt);
  return tokenUsage && longCalls.length > 0 ? { ...tokenUsage, longCalls } : tokenUsage;
}

/** The same for a streamed result, once the stream has ended. */
export async function extractStreamResultTokenUsage(result: {
  usage: PromiseLike<unknown>;
  steps: PromiseLike<readonly { usage?: unknown }[]>;
}): Promise<AiTokenUsage | null> {
  const [usage, steps] = await Promise.all([result.usage, result.steps]);
  return extractGenerateResultTokenUsage({ usage, steps });
}

export function addAiTokenUsage(
  first: AiTokenUsage | null | undefined,
  second: AiTokenUsage | null | undefined,
): AiTokenUsage | null {
  if (!first) return second ?? null;
  if (!second) return first;

  const longCalls = [...(first.longCalls ?? []), ...(second.longCalls ?? [])];
  return {
    ...(longCalls.length > 0 ? { longCalls } : {}),
    inputTokens: first.inputTokens + second.inputTokens,
    outputTokens: first.outputTokens + second.outputTokens,
    totalTokens: first.totalTokens + second.totalTokens,
    cacheReadTokens: (first.cacheReadTokens ?? 0) + (second.cacheReadTokens ?? 0),
    cacheWriteTokens: (first.cacheWriteTokens ?? 0) + (second.cacheWriteTokens ?? 0),
    reasoningTokens: (first.reasoningTokens ?? 0) + (second.reasoningTokens ?? 0),
    audioInputTokens: (first.audioInputTokens ?? 0) + (second.audioInputTokens ?? 0),
    audioOutputTokens: (first.audioOutputTokens ?? 0) + (second.audioOutputTokens ?? 0),
  };
}

export async function reserveAgentRuntimeUsage(input: {
  organizationId: string;
  operationKey: string;
  source: string;
  interactionId?: string | null;
  dimensions?: AgentRuntimeUsageDimensions;
}) {
  try {
    const usageEventResult = await reserveUsageEvent({
      organizationId: input.organizationId,
      featureId: usageFeatureIds.agentRuns,
      operationKey: input.operationKey,
      source: input.source,
      interactionId: input.interactionId ?? undefined,
      quantity: 1,
      dimensions: input.dimensions,
    });

    if (isErr(usageEventResult)) {
      logAgentRuntimeUsageError("usage event reservation failed", {
        organizationId: input.organizationId,
        operationKey: input.operationKey,
        source: input.source,
        error: formatUsageControlError(usageEventResult.error),
      });
      return false;
    }

    return true;
  } catch (error) {
    logAgentRuntimeUsageError("usage event reservation threw", {
      organizationId: input.organizationId,
      operationKey: input.operationKey,
      source: input.source,
      err: serializeErrorForLog(error),
    });
    return false;
  }
}

export async function trackSucceededAgentRuntimeUsage(input: {
  organizationId: string;
  operationKey: string;
  /** What the meter records for `tokenUsage`. */
  meter: AiMeterUsage;
  dimensions?: AgentRuntimeUsageDimensions;
  tokenUsage?: AiTokenUsage | null;
  aiCreditModelId?: string;
  aiCreditCredentialSource?: AiCreditCredentialSource;
  aiCreditSource?: string;
  interactionId?: string | null;
}) {
  try {
    const trackUsageResult = await completeAndTrackBillableUsage({
      organizationId: input.organizationId,
      operationKey: input.operationKey,
      autumnEventName: "agent_run.completed",
      unit: "run",
      dimensions: input.dimensions,
      tokenUsage: input.tokenUsage ?? null,
      meter: input.meter,
      aiCreditModelId: input.aiCreditModelId,
      aiCreditCredentialSource: input.aiCreditCredentialSource,
      interactionId: input.interactionId ?? undefined,
      aiCreditSource: input.aiCreditSource ?? "agent_runtime_complete",
    });

    if (isErr(trackUsageResult)) {
      logAgentRuntimeUsageError("usage event completion failed", {
        organizationId: input.organizationId,
        operationKey: input.operationKey,
        dimensions: input.dimensions,
        error: formatUsageControlError(trackUsageResult.error),
      });
    }
  } catch (error) {
    logAgentRuntimeUsageError("usage event completion threw", {
      organizationId: input.organizationId,
      operationKey: input.operationKey,
      err: serializeErrorForLog(error),
    });
  }
}

/**
 * Check AI access and reserve agent_runs usage for work that may finish in a
 * later process (for example a later workflow step). Pair with
 * {@link completeAgentRuntimeUsage} using the same operation key.
 */
export async function beginAgentRuntimeUsage(input: {
  organizationId: string;
  /** The project the run is about, or null: its AI switch decides whether it may run. */
  projectId: string | null;
  operationKey: string;
  source: string;
  interactionId?: string | null;
  dimensions?: AgentRuntimeUsageDimensions;
}) {
  const aiFeatures = await ensureAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: input.projectId,
  });
  if (!aiFeatures.ok) {
    throw new AiFeaturesRequiredError(aiFeatures.error);
  }

  await reserveAgentRuntimeUsage(input);
}

/** Complete a reservation from {@link beginAgentRuntimeUsage} once the work succeeds. */
export async function completeAgentRuntimeUsage(input: {
  organizationId: string;
  operationKey: string;
  meter: AiMeterUsage;
  interactionId?: string | null;
  dimensions?: AgentRuntimeUsageDimensions;
  tokenUsage: AiTokenUsage | null;
  aiCreditModelId?: string;
  aiCreditCredentialSource?: AiCreditCredentialSource;
  aiCreditSource?: string;
}) {
  const billableTokenUsage =
    input.tokenUsage && input.tokenUsage.totalTokens > 0 ? input.tokenUsage : null;

  await trackSucceededAgentRuntimeUsage({
    organizationId: input.organizationId,
    operationKey: input.operationKey,
    dimensions: input.dimensions,
    interactionId: input.interactionId,
    meter: input.meter,
    tokenUsage: billableTokenUsage,
    aiCreditModelId:
      input.aiCreditModelId ??
      (billableTokenUsage ? hyperlocaliseManagedGatewayModelId : undefined),
    aiCreditCredentialSource:
      input.aiCreditCredentialSource ?? (billableTokenUsage ? "gateway" : undefined),
    aiCreditSource: input.aiCreditSource,
  });
}

/**
 * Reserve agent_runs usage, run the work, then complete (+ optional AI Credit)
 * only when the work succeeds. Failures leave the reservation unbilled.
 */
export async function withAgentRuntimeUsageMetering<T>(input: {
  organizationId: string;
  /** The project the run is about, or null: its AI switch decides whether it may run. */
  projectId: string | null;
  operationKey: string;
  source: string;
  interactionId?: string | null;
  dimensions?: AgentRuntimeUsageDimensions;
  /** What the meter records when the work succeeds. */
  meter: AiMeterUsage | ((result: T) => AiMeterUsage);
  run: () => Promise<T>;
  extractTokenUsage?: (result: T) => AiTokenUsage | null;
  aiCreditModelId?: string | ((result: T) => string | undefined);
  aiCreditCredentialSource?: AiCreditCredentialSource;
  aiCreditSource?: string;
}): Promise<T> {
  await beginAgentRuntimeUsage({
    organizationId: input.organizationId,
    projectId: input.projectId,
    operationKey: input.operationKey,
    source: input.source,
    interactionId: input.interactionId,
    dimensions: input.dimensions,
  });

  const result = await input.run();

  await completeAgentRuntimeUsage({
    organizationId: input.organizationId,
    operationKey: input.operationKey,
    dimensions: input.dimensions,
    interactionId: input.interactionId,
    meter: typeof input.meter === "function" ? input.meter(result) : input.meter,
    tokenUsage: input.extractTokenUsage?.(result) ?? null,
    aiCreditModelId:
      typeof input.aiCreditModelId === "function"
        ? input.aiCreditModelId(result)
        : input.aiCreditModelId,
    aiCreditCredentialSource: input.aiCreditCredentialSource,
    aiCreditSource: input.aiCreditSource,
  });

  return result;
}

/** Our AI Gateway or the workspace's own key, for a model resolved per workspace. */
export function credentialSourceForLanguageModel(languageModel: {
  source: string;
}): AiCreditCredentialSource {
  return languageModel.source === "gateway" ? "gateway" : "byok";
}

/**
 * Token billing for an agent turn that ran a classifier and then the agent on the same resolved
 * model; model and key type are only set when there are tokens to bill.
 */
export function agentTurnTokenBilling(input: {
  classificationTokenUsage: AiTokenUsage | null;
  turnTokenUsage: AiTokenUsage | null;
  languageModel: { modelId: string; source: string };
}) {
  const tokenUsage = addAiTokenUsage(input.classificationTokenUsage, input.turnTokenUsage);
  return {
    tokenUsage,
    aiCreditModelId: tokenUsage ? input.languageModel.modelId : undefined,
    aiCreditCredentialSource: tokenUsage
      ? credentialSourceForLanguageModel(input.languageModel)
      : undefined,
  };
}

export type AiCallTokenUsageInput = {
  organizationId: string;
  source: string;
  lineItemId: AiTokenLineItemId;
  tokenUsage: AiTokenUsage | null | undefined;
  modelId: string;
  credentialSource: AiCreditCredentialSource;
  interactionId?: string | null;
  /** Stored as `project_id` so Reports can place the call in its project. */
  projectId?: string | null;
};

/**
 * Records the tokens of one AI call that is not part of an agent run or job, as
 * AI Credit only. `source` names where the call came from. Never throws: a
 * metering failure is logged and the caller's work continues. With `defer`, the
 * charge runs after the response (Next's `after()` through `deferAfterResponse`).
 */
export async function trackAiCallTokenUsage(
  input: AiCallTokenUsageInput,
  options?: { defer?: (task: () => Promise<unknown>) => void },
) {
  const tokenUsage = input.tokenUsage;
  if (!tokenUsage || tokenUsage.totalTokens <= 0) {
    return;
  }

  if (options?.defer) {
    options.defer(() => recordAiCallTokenUsage({ ...input, tokenUsage }));
    return;
  }

  await recordAiCallTokenUsage({ ...input, tokenUsage });
}

/** Bills a string translation result, whose token usages carry the models that served it. */
export async function trackStringTranslationTokenUsage(input: {
  organizationId: string;
  source: string;
  projectId?: string | null;
  tokenUsage: ModelTokenUsage | null | undefined;
  /** Tokens of the other models, when the languages used more than one. */
  otherModelUsage?: readonly ModelTokenUsage[];
}) {
  for (const tokenUsage of [input.tokenUsage, ...(input.otherModelUsage ?? [])]) {
    if (!tokenUsage?.modelId || !tokenUsage.credentialSource) continue;
    await trackAiCallTokenUsage({
      organizationId: input.organizationId,
      source: input.source,
      lineItemId: "ai.translate.tokens",
      tokenUsage: singleCallTokenUsage(tokenUsage),
      modelId: tokenUsage.modelId,
      credentialSource: tokenUsage.credentialSource,
      projectId: input.projectId,
    });
  }
}

async function recordAiCallTokenUsage(input: AiCallTokenUsageInput & { tokenUsage: AiTokenUsage }) {
  const tokenUsage = input.tokenUsage;

  const operationKey = `ai-call:${input.source}:${randomUUID()}`;
  try {
    const result = await trackAiCreditUsageInAutumn({
      organizationId: input.organizationId,
      parentOperationKey: operationKey,
      tokenUsage,
      meter: { lineItemId: input.lineItemId },
      source: input.source,
      modelId: input.modelId,
      credentialSource: input.credentialSource,
      interactionId: input.interactionId ?? undefined,
      dimensions: input.projectId ? { project_id: input.projectId } : undefined,
    });

    if (isErr(result)) {
      logAgentRuntimeUsageError("AI call token tracking failed", {
        organizationId: input.organizationId,
        operationKey,
        source: input.source,
        error: formatUsageControlError(result.error),
      });
    }
  } catch (error) {
    logAgentRuntimeUsageError("AI call token tracking threw", {
      organizationId: input.organizationId,
      operationKey,
      source: input.source,
      err: serializeErrorForLog(error),
    });
  }
}

/**
 * Records the tokens of an AI call that was free before the usage meter: it is charged only with
 * the new billing on. Never throws. Pass `operationKey` when the work itself can be repeated.
 */
export async function trackMeterOnlyAiCall(
  input: AiCallTokenUsageInput & { operationKey?: string },
) {
  const { tokenUsage } = input;
  if (!tokenUsage) return;

  const operationKey = input.operationKey ?? `ai-call:${input.source}:${randomUUID()}`;
  const logContext = {
    organizationId: input.organizationId,
    operationKey,
    source: input.source,
  };
  try {
    const result = await recordMeterOnlyAiUsage({
      organizationId: input.organizationId,
      parentOperationKey: operationKey,
      tokenUsage,
      meter: { lineItemId: input.lineItemId },
      source: input.source,
      modelId: input.modelId,
      credentialSource: input.credentialSource,
      interactionId: input.interactionId ?? undefined,
      dimensions: input.projectId ? { project_id: input.projectId } : undefined,
    });
    if (isErr(result)) {
      logAgentRuntimeUsageError("AI call metering failed", {
        ...logContext,
        error: formatUsageControlError(result.error),
      });
    }
  } catch (error) {
    logAgentRuntimeUsageError("AI call metering threw", {
      ...logContext,
      err: serializeErrorForLog(error),
    });
  }
}
