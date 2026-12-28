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
import {
  credentialSourceForLanguageModel,
  extractGenerateResultTokenUsage,
  trackAiCallTokenUsage,
} from "@/lib/billing/agent-runtime-usage";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";

import type { SubagentCallOptions, HyperlocaliseSubagentType } from "./types";
import { repositorySubagent } from "./repository";

type SubagentGenerate = {
  generate(input: {
    prompt: string;
    options: SubagentCallOptions;
    abortSignal?: AbortSignal;
  }): Promise<{
    text: string;
    usage?: unknown;
    totalUsage?: unknown;
  }>;
};

const subagents: Record<HyperlocaliseSubagentType, SubagentGenerate> = {
  repository: repositorySubagent as SubagentGenerate,
};

/**
 * Looks up the workspace model once, runs the subagent on it and bills its tokens by it.
 * `usageSource` names the caller on the AI Credit row.
 */
export async function runSubagent(
  subagentType: HyperlocaliseSubagentType,
  options: SubagentCallOptions,
  metering: { usageSource: string },
  call: { abortSignal?: AbortSignal } = {},
): Promise<{ text: string }> {
  const languageModel =
    options.languageModel ??
    (await resolveHyperlocaliseAgentLanguageModel({
      capability: subagentType === "repository" ? "coding" : "ask",
      organizationId: options.toolContext.organizationId,
      projectId: options.toolContext.projectId,
    }));
  const result = await subagents[subagentType].generate({
    prompt: "Complete the task and return a concise summary for the end user.",
    options: { ...options, languageModel },
    ...(call.abortSignal ? { abortSignal: call.abortSignal } : {}),
  });
  await trackAiCallTokenUsage({
    organizationId: options.toolContext.organizationId,
    source: metering.usageSource,
    lineItemId: "ai.agent.tokens",
    tokenUsage: extractGenerateResultTokenUsage(result),
    modelId: languageModel.modelId,
    credentialSource: credentialSourceForLanguageModel(languageModel),
    projectId: options.toolContext.projectId,
  });
  return { text: result.text };
}
