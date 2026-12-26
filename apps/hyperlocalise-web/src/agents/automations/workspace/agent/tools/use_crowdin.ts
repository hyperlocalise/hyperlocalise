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

import { defineAgentTool, type AgentToolExecuteOptions } from "@/agents/_runtime/define-agent-tool";
import {
  SUBAGENT_NO_QUESTIONS_RULES,
  SUBAGENT_RESPONSE_FORMAT,
  WORKFLOW_AGENT_TIMEOUT,
} from "@/lib/agent-runtime/subagents/constants";
import { resolveWorkspaceAutomationModel } from "@/lib/agents/workspace-automation-types";
import {
  extractGenerateResultTokenUsage,
  withAgentRuntimeUsageMetering,
} from "@/lib/billing/agent-runtime-usage";

import type { WorkspaceOrchestratorSession } from "../context";
import { composeSkillToolInstructions } from "../workspace-skill-instructions";
import { createCrowdinReviewTools } from "./crowdin-review-tools";

const CROWDIN_TOOL_STEP_LIMIT = 10;

const useCrowdinInputSchema = z.object({
  objective: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .describe(
      "What Crowdin evidence to gather for translation review: source strings, locales, surrounding context, and the review question.",
    ),
});

export function createUseCrowdinTool(session: WorkspaceOrchestratorSession) {
  return defineAgentTool({
    description:
      "Look up Crowdin glossary, translation memory, style guidance, and translation recommendations for strings under review. Pass source strings, locales, and surrounding context from prior steps.",
    inputSchema: useCrowdinInputSchema,
    execute: async ({ objective }, { abortSignal, toolCallId }: AgentToolExecuteOptions = {}) => {
      const crowdin = session.automation.toolConfig.crowdin;
      const projectId = crowdin?.projectId?.trim();
      if (!crowdin?.enabled || !projectId) {
        throw new Error("crowdin_not_configured");
      }

      const tools = createCrowdinReviewTools({
        organizationId: session.organizationId,
        projectId,
        actorUserId: session.automation.authorUserId,
      });

      const agent = new ToolLoopAgent({
        model: resolveWorkspaceAutomationModel(session.automation.model),
        tools,
        instructions: [
          "You are gathering Crowdin evidence for a workspace automation translation review.",
          "Use search_concordance for glossary and translation-memory matches per changed key.",
          "Use get_style_guide for project translation context and Crowdin AI style prompts.",
          "Use recommend_translation only when repo values conflict with glossary/TM or wording is ambiguous.",
          "Stay read-only. Do not write translations back to Crowdin.",
          "Return one entry per queried key: bullet with `key · locale` and description, then `> Recommendation:` blockquote. No sub-bullets, no standalone Crowdin section.",
          SUBAGENT_NO_QUESTIONS_RULES,
          SUBAGENT_RESPONSE_FORMAT,
        ].join("\n"),
        stopWhen: isStepCount(CROWDIN_TOOL_STEP_LIMIT),
        timeout: WORKFLOW_AGENT_TIMEOUT,
      });

      const taskInstructions = composeSkillToolInstructions({
        skillIds: session.automation.skillIds ?? [],
        tool: "use_crowdin",
        customerInstructions: session.automation.instructions,
      });

      const result = await withAgentRuntimeUsageMetering({
        organizationId: session.organizationId,
        projectId,
        operationKey: `workspace-crowdin:${session.run.id}:${toolCallId ?? crypto.randomUUID()}:agent_runs`,
        source: "workspace_crowdin_agent",
        dimensions: {
          surface: "automation",
          agent_surface: "crowdin",
          project_id: projectId,
        },
        meter: { lineItemId: "ai.agent.tokens" },
        extractTokenUsage: extractGenerateResultTokenUsage,
        aiCreditModelId: resolveWorkspaceAutomationModel(session.automation.model),
        run: () =>
          agent.generate({
            abortSignal,
            messages: [
              {
                role: "user",
                content: [
                  `Objective: ${objective}`,
                  `Crowdin project: ${projectId}`,
                  taskInstructions ? `Automation instructions:\n${taskInstructions}` : null,
                ]
                  .filter((line): line is string => Boolean(line))
                  .join("\n\n"),
              },
            ],
          }),
      });

      const summary = result.text.trim() || "Completed Crowdin review with no textual summary.";
      const payload = {
        summary,
        projectId,
      };
      session.stepResults.use_crowdin = payload;
      return payload;
    },
  });
}
