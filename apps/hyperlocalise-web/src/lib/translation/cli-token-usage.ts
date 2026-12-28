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
import { hyperlocaliseAgentModelId } from "@/lib/agent-runtime/loops/model-id";
import { toVercelAiGatewayModelId } from "@/lib/providers/shared/vercel-ai-gateway-model-id";
import {
  isSandboxMachineTranslation,
  type SandboxByokCredential,
  type SandboxLlmCredential,
} from "@/lib/translation/sandbox-llm";

export type CliTokenUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  modelId?: string;
  credentialSource?: "gateway" | "byok";
};

export type CliBilledTokenUsage = CliTokenUsage & {
  modelId: string;
  credentialSource: "gateway" | "byok";
};

function nonnegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function optionalPositiveInt(value: number): number | undefined {
  return value > 0 ? value : undefined;
}

function exclusiveTokenPool(total: number, ...subsets: number[]): number {
  return Math.max(0, total - subsets.reduce((sum, count) => sum + count, 0));
}

export function appendHlRunReportOutput(command: string, reportPath: string): string {
  const quotedPath = `'${reportPath.replaceAll("'", "'\\''")}'`;
  return `${command} --output ${quotedPath} --output-detail summary`;
}

export function parseCliTokenUsage(value: unknown): CliTokenUsage | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const reportedInputTokens =
    nonnegativeInt(record.inputTokens) || nonnegativeInt(record.promptTokens);
  const reportedOutputTokens =
    nonnegativeInt(record.outputTokens) || nonnegativeInt(record.completionTokens);
  const cacheReadTokens = nonnegativeInt(record.cachedInputTokens);
  const cacheWriteTokens = nonnegativeInt(record.cacheWriteInputTokens);
  const reasoningTokens = nonnegativeInt(record.reasoningTokens);
  const inputTokens = exclusiveTokenPool(reportedInputTokens, cacheReadTokens, cacheWriteTokens);
  const outputTokens = exclusiveTokenPool(reportedOutputTokens, reasoningTokens);
  const exclusiveTotal =
    inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens + reasoningTokens;
  const totalTokens = exclusiveTotal > 0 ? exclusiveTotal : nonnegativeInt(record.totalTokens);

  if (totalTokens <= 0) {
    return null;
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    cacheReadTokens: optionalPositiveInt(cacheReadTokens),
    cacheWriteTokens: optionalPositiveInt(cacheWriteTokens),
    reasoningTokens: optionalPositiveInt(reasoningTokens),
  };
}

export function addCliTokenUsage(
  left: CliTokenUsage | null | undefined,
  right: CliTokenUsage | null | undefined,
): CliTokenUsage | null {
  if (!left) return right ?? null;
  if (!right) return left;

  const cacheReadTokens = (left.cacheReadTokens ?? 0) + (right.cacheReadTokens ?? 0);
  const cacheWriteTokens = (left.cacheWriteTokens ?? 0) + (right.cacheWriteTokens ?? 0);
  const reasoningTokens = (left.reasoningTokens ?? 0) + (right.reasoningTokens ?? 0);

  return {
    inputTokens: left.inputTokens + right.inputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    totalTokens: left.totalTokens + right.totalTokens,
    cacheReadTokens: optionalPositiveInt(cacheReadTokens),
    cacheWriteTokens: optionalPositiveInt(cacheWriteTokens),
    reasoningTokens: optionalPositiveInt(reasoningTokens),
    ...((left.modelId ?? right.modelId) ? { modelId: left.modelId ?? right.modelId } : {}),
    ...((left.credentialSource ?? right.credentialSource)
      ? { credentialSource: left.credentialSource ?? right.credentialSource }
      : {}),
  };
}

/** Adds a run's tokens to the ones its model already spent, so each model is billed apart. */
export function addModelTokenUsage<T extends CliTokenUsage>(
  usages: readonly T[],
  usage: T | null | undefined,
): T[] {
  if (!usage) return [...usages];
  const index = usages.findIndex(
    (item) => item.modelId === usage.modelId && item.credentialSource === usage.credentialSource,
  );
  if (index < 0) return [...usages, usage];
  return usages.map((item, position) =>
    position === index ? { ...item, ...addCliTokenUsage(item, usage) } : item,
  );
}

/** The arguments `completeAndTrackBillableUsage` takes for work on one or more models. */
export function billedModelUsage(usages: readonly CliBilledTokenUsage[]) {
  const [first, ...otherModelUsage] = usages;
  return {
    tokenUsage: first ?? null,
    aiCreditModelId: first?.modelId,
    aiCreditCredentialSource: first?.credentialSource,
    otherModelUsage,
  };
}

export function sandboxTranslationBillingMetadata(
  byok?: SandboxLlmCredential | null,
): Pick<CliBilledTokenUsage, "modelId" | "credentialSource"> {
  if (byok) {
    return {
      modelId: toVercelAiGatewayModelId({ provider: byok.provider, model: byok.model }),
      credentialSource: byok.managed ? "gateway" : "byok",
    };
  }

  return {
    modelId: `openai/${hyperlocaliseAgentModelId}`,
    credentialSource: "gateway",
  };
}

export function withCliBillingMetadata(
  usage: CliTokenUsage | null | undefined,
  byok?: SandboxByokCredential | null,
): CliBilledTokenUsage | null {
  // Lara is billed by source characters, and its report has no tokens.
  if (!usage || isSandboxMachineTranslation(byok)) {
    return null;
  }

  if (usage.modelId && usage.credentialSource)
    return { ...usage, modelId: usage.modelId, credentialSource: usage.credentialSource };
  return {
    ...usage,
    ...sandboxTranslationBillingMetadata(byok),
  };
}
