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
import { isStepCount, ToolLoopAgent } from "ai";
import { z } from "zod";

import { loadSubagentInstructions } from "@/agents/_runtime/loader";
import { getHyperlocaliseAgentModel } from "@/lib/agent-runtime/loops/model";
import { buildSubagentToolSet } from "@/lib/agent-runtime/subagents/build-subagent-tools";
import {
  SUBAGENT_NO_QUESTIONS_RULES,
  SUBAGENT_STEP_LIMIT,
  SUBAGENT_TIMEOUT,
} from "@/lib/agent-runtime/subagents/constants";
import type { SubagentCallOptions } from "@/lib/agent-runtime/subagents/types";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";

const callOptionsSchema = z.object({
  toolContext: z.custom<SubagentCallOptions["toolContext"]>(),
  task: z.string(),
  instructions: z.string(),
  languageModel: z.custom<SubagentCallOptions["languageModel"]>().optional(),
});

function buildRepositorySystemPrompt() {
  const base = loadSubagentInstructions({ agentId: "hyperlocalise", subagentId: "repository" });
  return `${base}

## Rules
${SUBAGENT_NO_QUESTIONS_RULES}`;
}

export const REPOSITORY_SYSTEM_PROMPT = buildRepositorySystemPrompt();

export const repositorySubagent = new ToolLoopAgent({
  // Replaced in prepareCall by the calling workspace's model.
  model: getHyperlocaliseAgentModel(),
  instructions: REPOSITORY_SYSTEM_PROMPT,
  stopWhen: isStepCount(SUBAGENT_STEP_LIMIT),
  timeout: SUBAGENT_TIMEOUT,
  callOptionsSchema,
  // @ts-expect-error Dynamic toolset is assembled in prepareCall from ToolContext.
  prepareCall: async ({ options, ...settings }) => {
    if (!options) {
      throw new Error("Repository subagent requires call options.");
    }

    const tools = buildSubagentToolSet(options.toolContext, "repository");
    const activeTools = Object.keys(tools) as Array<keyof typeof tools>;
    const languageModel =
      options.languageModel ??
      (await resolveHyperlocaliseAgentLanguageModel({
        capability: "coding",
        organizationId: options.toolContext.organizationId,
        projectId: options.toolContext.projectId,
      }));

    return {
      ...settings,
      model: languageModel.model,
      tools,
      activeTools: activeTools.length > 0 ? activeTools : undefined,
      instructions: `${REPOSITORY_SYSTEM_PROMPT}

## Task
${options.task}

## Detailed instructions
${options.instructions}`,
    };
  },
});
