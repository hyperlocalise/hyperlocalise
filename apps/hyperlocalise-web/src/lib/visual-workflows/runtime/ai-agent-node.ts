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
import { generateText, isStepCount, Output, ToolLoopAgent, type ToolSet } from "ai";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { defineAgentTool, type AgentToolExecuteOptions } from "@/agents/_runtime/define-agent-tool";
import { loadSharedSkill } from "@/agents/_runtime/loader";
import {
  loadWorkspaceSkillProcedures,
  resolveWorkspaceSkillSharedSkills,
} from "@/agents/automations/workspace/agent/workspace-skill-instructions";
import {
  resolveWorkspaceWebSearchGatewayTools,
  webSearchProviderInstructions,
} from "@/agents/automations/workspace/agent/tools/use_web_search";
import {
  SUBAGENT_NO_QUESTIONS_RULES,
  WORKFLOW_AGENT_TIMEOUT,
} from "@/lib/agent-runtime/subagents/constants";
import { repositoryWorkflowToolNames } from "@/lib/agent-runtime/tools/manifest";
import { createFetchTool } from "@/lib/agent-runtime/tools/workspace/fetch";
import { resolveWorkspaceAutomationModel } from "@/lib/agents/workspace-automation-types";
import {
  credentialSourceForLanguageModel,
  extractGenerateResultTokenUsage,
  trackAiCallTokenUsage,
  withAgentRuntimeUsageMetering,
} from "@/lib/billing/agent-runtime-usage";
import { glossaryHiddenFromAiSql } from "@/lib/ai/ai-policy";
import { db, schema } from "@/lib/database/client";
import { resolveWorkspaceKnowledgeFlag } from "@/lib/flags/workspace-flags";
import { searchGlossaryConcordance } from "@/lib/glossary/glossary-concordance";
import { createLogger } from "@/lib/log";
import { loadUploadedGuidelinesContext } from "@/lib/knowledge-memory/uploaded-guidelines-context";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";

import {
  VISUAL_AI_AGENT_STEP_LIMIT,
  hasConflictingVisualAiAgentTools,
  missingVisualAiAgentSkillTools,
  type VisualAiAgentToolId,
} from "../catalog/ai-agent-tools";
import type { WorkflowOutputField } from "../schema/types";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
import { WORKFLOW_LIMITS } from "./limits";
import { workflowStructuredOutputSchema } from "./structured-output";

const logger = createLogger("visual-workflow-ai-agent");

const WEB_SEARCH_STEP_LIMIT = 8;
const GITHUB_SANDBOX_TIMEOUT_MS = WORKFLOW_LIMITS.aiTimeoutMs + 5 * 60 * 1000;
/**
 * Read-only repository tools. Tools that change files are left out, and so is `bash`: the
 * sandbox was cloned with the installation token and can reach the network, and the agent may
 * read untrusted text (web pages, repository content) that could tell it to send the token out.
 */
export const GITHUB_READ_TOOL_NAMES = repositoryWorkflowToolNames.filter(
  (name) => name !== "write" && name !== "applyPatch" && name !== "bash",
);

export type VisualAiAgentNodeInput = {
  organizationId: string;
  nodeId: string;
  visualWorkflowRunId?: string;
  prompt: string;
  instructions: string;
  skillIds: readonly string[];
  tools: readonly VisualAiAgentToolId[];
  githubInstallationRepositoryId: string;
  githubRef: string;
  outputFields: readonly WorkflowOutputField[];
  signal?: AbortSignal;
};

type GithubRepositoryTarget = {
  fullName: string;
  installationId: string;
  ref: string;
};

type AgentFailure = Extract<VisualWorkflowNodeExecutionResult, { ok: false }>;

function failure(code: string, message: string): AgentFailure {
  return { ok: false, error: { code, message } };
}

/** Shared procedures the skills refer to, then the skills' own procedures. */
export function composeVisualAiAgentSkillSections(skillIds: readonly string[]): string[] {
  if (skillIds.length === 0) {
    return [];
  }
  return [
    ...resolveWorkspaceSkillSharedSkills(skillIds).map(loadSharedSkill),
    ...loadWorkspaceSkillProcedures(skillIds),
  ].filter((section) => section.trim().length > 0);
}

export function composeVisualAiAgentInstructions(input: {
  instructions: string;
  skillSections: readonly string[];
  tools: readonly VisualAiAgentToolId[];
  repository: GithubRepositoryTarget | null;
}): string {
  const sections = [
    [
      "You are an AI agent step in an automated Hyperlocalise workflow.",
      "Complete the task in the user message. Your final message is the step's result and is passed to the next step, so return the result itself, not a description of what you did.",
      SUBAGENT_NO_QUESTIONS_RULES,
    ].join("\n"),
  ];
  if (input.tools.length > 0) {
    sections.push(
      "Use your tools when the task needs facts you do not have. Cite the sources (URLs, file paths, commit SHAs, glossary or guideline names) you rely on.",
    );
  }
  if (input.repository) {
    sections.push(
      [
        "## Repository",
        `The GitHub repository ${input.repository.fullName} is checked out at ${input.repository.ref} in your workspace.`,
        "Read it with the repository tools. The checkout is read-only for this task: do not try to change files, commit or push.",
      ].join("\n"),
    );
  }
  sections.push(...input.skillSections);
  const customer = input.instructions.trim();
  if (customer) {
    sections.push(`## Workflow instructions\n\n${customer}`);
  }
  return sections.join("\n\n");
}

async function resolveGithubRepository(input: {
  organizationId: string;
  repositoryId: string;
  ref: string;
}): Promise<GithubRepositoryTarget | null> {
  const [row] = await db
    .select({
      fullName: schema.githubInstallationRepositories.fullName,
      defaultBranch: schema.githubInstallationRepositories.defaultBranch,
      installationId: schema.githubInstallationRepositories.githubInstallationId,
      enabled: schema.githubInstallationRepositories.enabled,
      archived: schema.githubInstallationRepositories.archived,
    })
    .from(schema.githubInstallationRepositories)
    .where(
      and(
        eq(schema.githubInstallationRepositories.id, input.repositoryId),
        eq(schema.githubInstallationRepositories.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  // The step's picker offers only enabled, unarchived repositories; a run holds to the same.
  if (!row || !row.enabled || row.archived) {
    return null;
  }
  return {
    fullName: row.fullName,
    installationId: row.installationId,
    ref: input.ref.trim() || row.defaultBranch?.trim() || "main",
  };
}

function createSearchWebTool(input: VisualAiAgentNodeInput) {
  const provider = "auto" as const;
  const model = resolveWorkspaceAutomationModel(undefined);
  return defineAgentTool({
    description:
      "Search the live web for current facts, competitors, markets or news. Returns a short summary with source titles and URLs.",
    inputSchema: z.object({
      objective: z
        .string()
        .trim()
        .min(1)
        .max(4000)
        .describe("What to find out, including markets, languages or time range when relevant."),
    }),
    execute: async ({ objective }, options: AgentToolExecuteOptions = {}) => {
      const agent = new ToolLoopAgent({
        model,
        tools: resolveWorkspaceWebSearchGatewayTools(provider),
        instructions: [
          "You are gathering current web research for a workflow step.",
          webSearchProviderInstructions(provider),
          "Cite titles and URLs for the sources you rely on.",
          "Return a concise factual summary with the key findings.",
          SUBAGENT_NO_QUESTIONS_RULES,
        ].join("\n"),
        stopWhen: isStepCount(WEB_SEARCH_STEP_LIMIT),
        timeout: WORKFLOW_AGENT_TIMEOUT,
      });
      const result = await withAgentRuntimeUsageMetering({
        organizationId: input.organizationId,
        projectId: null,
        operationKey: `visual-workflow-web-search:${input.visualWorkflowRunId ?? "test"}:${input.nodeId}:${options.toolCallId ?? crypto.randomUUID()}:agent_runs`,
        source: "visual_workflow_web_search_agent",
        dimensions: { surface: "visual_workflow", agent_surface: "web_search", provider },
        meter: { lineItemId: "ai.agent.tokens" },
        extractTokenUsage: extractGenerateResultTokenUsage,
        aiCreditModelId: model,
        run: () =>
          agent.generate({
            prompt: `Objective: ${objective}`,
            ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
          }),
      });
      return { summary: result.text.trim() || "The search found nothing to report." };
    },
  });
}

function createSearchGlossaryTool(organizationId: string) {
  return defineAgentTool({
    description:
      "Look up approved and forbidden terms in the workspace's glossaries for a source text and locale pair.",
    inputSchema: z.object({
      sourceText: z.string().trim().min(1).max(2000).describe("Source text or term to look up."),
      sourceLocale: z.string().trim().min(1).max(35).describe("BCP-47 source locale tag."),
      targetLocale: z.string().trim().min(1).max(35).describe("BCP-47 target locale tag."),
      limit: z.number().int().min(1).max(20).default(10).describe("Maximum terms to return."),
    }),
    execute: async (input) => {
      const glossaries = await db
        .select({ id: schema.glossaries.id })
        .from(schema.glossaries)
        .where(
          and(
            eq(schema.glossaries.organizationId, organizationId),
            eq(schema.glossaries.source, "native"),
            eq(schema.glossaries.status, "active"),
            eq(schema.glossaries.sourceLocale, input.sourceLocale),
            sql`not ${glossaryHiddenFromAiSql()}`,
          ),
        );
      if (glossaries.length === 0) {
        return { terms: [] };
      }
      const matches = await searchGlossaryConcordance({
        organizationId,
        glossaryIds: glossaries.map((glossary) => glossary.id),
        sourceLocale: input.sourceLocale,
        targetLocales: [input.targetLocale],
        sourceText: input.sourceText,
        limit: input.limit,
      });
      return {
        terms: matches.map((match) => ({
          sourceTerm: match.sourceTerm,
          targetTerm: match.targetTerm,
          description: match.description,
          forbidden: match.termStatus.forbidden,
          glossaryName: match.glossaryName,
        })),
      };
    },
  });
}

function createSearchGuidelinesTool(organizationId: string) {
  let enabled: Promise<boolean> | null = null;
  return defineAgentTool({
    description:
      "Search the workspace's uploaded guideline documents (style guides, brand voice, locale rules) for passages relevant to a question.",
    inputSchema: z.object({
      query: z
        .string()
        .trim()
        .min(1)
        .max(4000)
        .describe("Question or source text the passages must be relevant to."),
      locales: z
        .array(z.string().trim().min(1).max(35))
        .max(10)
        .default([])
        .describe("Target locales to prefer, as BCP-47 tags. Leave empty for all."),
    }),
    execute: async ({ query, locales }) => {
      enabled ??= resolveWorkspaceKnowledgeFlag({ organizationId });
      if (!(await enabled)) {
        return { found: false, error: "Guidelines are not enabled for this workspace." };
      }
      const guidelines = await loadUploadedGuidelinesContext({
        organizationId,
        targetLocales: locales,
        sourceText: query,
      });
      return {
        found: guidelines.text.length > 0,
        guidelines: guidelines.text,
        documents: guidelines.documents.map((document) => document.title),
      };
    },
  });
}

async function startGithubWorkspace(input: {
  organizationId: string;
  visualWorkflowRunId?: string;
  target: GithubRepositoryTarget;
}): Promise<{ tools: ToolSet; stop: () => Promise<void> }> {
  const [sandbox, repositoryAgent] = await Promise.all([
    import("@/lib/agents/github/github-repository-automation-sandbox"),
    import("@/agents/automations/workspace/agent/repository-agent"),
  ]);
  const sandboxId = await sandbox.createGithubRepositoryAutomationSandbox({
    installationId: input.target.installationId,
    repositoryFullName: input.target.fullName,
    revision: input.target.ref,
    cloneDepth: 50,
    timeoutMs: GITHUB_SANDBOX_TIMEOUT_MS,
  });
  const stop = () =>
    sandbox.disposeGithubRepositoryAutomationSandbox(sandboxId).catch(() => undefined);
  try {
    const allTools = repositoryAgent.buildRepositoryAgentTools(
      repositoryAgent.buildRepositoryAgentToolContext({
        runId: `visual-workflow:${input.visualWorkflowRunId ?? "test"}`,
        organizationId: input.organizationId,
        sandboxId,
        gitlabContext: null,
      }),
    );
    const tools: ToolSet = {};
    for (const name of GITHUB_READ_TOOL_NAMES) {
      const tool = allTools[name];
      if (tool) {
        tools[name] = tool;
      }
    }
    return { tools, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

/** Run an AI agent step: one model call, or a tool loop when the step has tools. */
export async function runVisualAiAgentNode(
  input: VisualAiAgentNodeInput,
): Promise<VisualWorkflowNodeExecutionResult> {
  const tools = [...new Set(input.tools)];
  const skillIds = [...new Set(input.skillIds)];
  if (missingVisualAiAgentSkillTools(skillIds, tools).length > 0) {
    return failure(
      "ai_agent_skill_tools_required",
      "A selected skill needs a tool that is not turned on for this step.",
    );
  }

  // Checked again here, not only in the schema: a step that reads a repository never gets fetch.
  if (hasConflictingVisualAiAgentTools(tools)) {
    return failure(
      "ai_agent_tools_conflict",
      "Reading a GitHub repository and reading web pages cannot be turned on in the same step.",
    );
  }

  let repository: GithubRepositoryTarget | null = null;
  if (tools.includes("github_repository")) {
    if (!input.githubInstallationRepositoryId.trim()) {
      return failure("missing_github_repository", "Choose the GitHub repository the agent reads.");
    }
    repository = await resolveGithubRepository({
      organizationId: input.organizationId,
      repositoryId: input.githubInstallationRepositoryId.trim(),
      ref: input.githubRef,
    });
    if (!repository) {
      return failure(
        "github_repository_not_found",
        "The GitHub repository is no longer connected to this workspace.",
      );
    }
  }

  // The deadline covers the checkout too, so a slow clone cannot stretch the step.
  const timeout = AbortSignal.timeout(WORKFLOW_LIMITS.aiTimeoutMs);
  const abortSignal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
  let workspace: Awaited<ReturnType<typeof startGithubWorkspace>> | null = null;
  try {
    // Before the checkout, so a model or key problem does not cost a sandbox.
    const languageModel = await resolveHyperlocaliseAgentLanguageModel({
      organizationId: input.organizationId,
      projectId: null,
    });
    if (repository) {
      try {
        workspace = await startGithubWorkspace({
          organizationId: input.organizationId,
          visualWorkflowRunId: input.visualWorkflowRunId,
          target: repository,
        });
      } catch (error) {
        logger.error(
          { runId: input.visualWorkflowRunId, ...safeErrorLogFields(error) },
          "AI agent step could not check out its repository",
        );
        return failure(
          "github_repository_unavailable",
          "The GitHub repository could not be checked out. Check the branch and the GitHub connection.",
        );
      }
    }

    const toolSet: ToolSet = { ...workspace?.tools };
    if (tools.includes("web_search")) {
      toolSet.search_web = createSearchWebTool(input);
    }
    if (tools.includes("fetch_url")) {
      toolSet.fetch = createFetchTool();
    }
    if (tools.includes("search_glossary")) {
      toolSet.search_glossary = createSearchGlossaryTool(input.organizationId);
    }
    if (tools.includes("search_guidelines")) {
      toolSet.search_guidelines = createSearchGuidelinesTool(input.organizationId);
    }
    const hasTools = Object.keys(toolSet).length > 0;
    const system =
      hasTools || input.instructions.trim() || skillIds.length > 0
        ? composeVisualAiAgentInstructions({
            instructions: input.instructions,
            skillSections: composeVisualAiAgentSkillSections(skillIds),
            tools,
            repository,
          })
        : undefined;

    const structured = input.outputFields.some((field) => field.path.startsWith("json."));
    const result = await generateText({
      model: languageModel.model,
      ...(system ? { system } : {}),
      prompt: input.prompt,
      // Asks a busy model again. It repeats only the refused request, never a tool that already ran.
      maxRetries: 2,
      ...(hasTools
        ? {
            tools: toolSet,
            stopWhen: isStepCount(VISUAL_AI_AGENT_STEP_LIMIT),
          }
        : {}),
      ...(structured
        ? {
            output: Output.object({
              schema: workflowStructuredOutputSchema(input.outputFields),
            }),
          }
        : {}),
      abortSignal,
    });
    await trackAiCallTokenUsage({
      organizationId: input.organizationId,
      source: "visual_workflow_ai_step",
      lineItemId: "ai.agent.tokens",
      tokenUsage: extractGenerateResultTokenUsage(result),
      modelId: languageModel.modelId,
      credentialSource: credentialSourceForLanguageModel(languageModel),
    });
    const json = structured ? result.output : undefined;
    return {
      ok: true,
      output: {
        text: result.text,
        ...(json !== undefined ? { json } : {}),
      },
    };
  } catch (error) {
    if (!input.signal?.aborted) {
      logger.error(
        {
          runId: input.visualWorkflowRunId,
          timedOut: timeout.aborted,
          ...safeErrorLogFields(error),
        },
        "AI agent step failed",
      );
    }
    return failure(
      "ai_agent_failed",
      "AI generation failed or returned an invalid structured result.",
    );
  } finally {
    await workspace?.stop();
  }
}
