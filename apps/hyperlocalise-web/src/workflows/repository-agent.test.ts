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
import { describe, expect, it, vi, beforeEach } from "vite-plus/test";

vi.mock("workflow", () => ({
  FatalError: class FatalError extends Error {},
  getWorkflowMetadata: vi.fn(() => ({ workflowRunId: "run_123" })),
}));

const {
  authMock,
  buildHyperlocaliseAgentInstructionsMock,
  buildToolsMock,
  createMock,
  generateMock,
  getInstallationOctokitMock,
  getMock,
  installCommandMock,
  meteringSpy,
  postGitHubRepositoryAnswerMock,
  resolveHyperlocaliseAgentLanguageModelMock,
  stopMock,
  toolLoopAgentCtor,
} = vi.hoisted(() => {
  const authMock = vi.fn(async () => ({ token: "installation-token" }));
  const buildHyperlocaliseAgentInstructionsMock = vi.fn(() => "sys");
  const buildToolsMock = vi.fn(() => ({}));
  const installCommandMock = vi.fn(async () => ({ exitCode: 0 }));
  const stopMock = vi.fn();
  const createMock = vi.fn(async () => ({ name: "sbx_1", runCommand: installCommandMock }));
  const getMock = vi.fn(async () => ({ stop: stopMock }));
  const getInstallationOctokitMock = vi.fn(async () => ({ auth: authMock }));
  const generateMock = vi.fn(async () => ({ text: "done" }));
  const resolveHyperlocaliseAgentLanguageModelMock = vi.fn(async () => ({
    model: { modelId: "x" } as unknown,
    source: "gateway" as string,
    modelId: "openai/x",
  }));
  const toolLoopAgentCtor = vi.fn(function ToolLoopAgent(_options: unknown) {
    return { generate: generateMock };
  });

  const meteringSpy = vi.fn();
  const postGitHubRepositoryAnswerMock = vi.fn(async () => undefined);

  return {
    authMock,
    buildHyperlocaliseAgentInstructionsMock,
    buildToolsMock,
    createMock,
    generateMock,
    getInstallationOctokitMock,
    getMock,
    installCommandMock,
    meteringSpy,
    postGitHubRepositoryAnswerMock,
    resolveHyperlocaliseAgentLanguageModelMock,
    stopMock,
    toolLoopAgentCtor,
  };
});

vi.mock("@vercel/sandbox", () => ({ Sandbox: { create: createMock, get: getMock } }));

vi.mock("ai", () => ({ ToolLoopAgent: toolLoopAgentCtor }));

vi.mock("@/lib/agents/github/app", () => ({
  getInstallationOctokit: getInstallationOctokitMock,
}));

vi.mock("@/lib/agents/github/bot", () => ({
  postGitHubRepositoryAnswer: postGitHubRepositoryAnswerMock,
}));

vi.mock("@/lib/agent-runtime/loops/hyperlocalise-agent", () => ({
  buildHyperlocaliseAgentInstructions: buildHyperlocaliseAgentInstructionsMock,
}));

vi.mock("@/lib/billing/agent-runtime-usage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/agent-runtime-usage")>();
  return {
    ...actual,
    withAgentRuntimeUsageMetering: (
      input: Parameters<typeof actual.withAgentRuntimeUsageMetering>[0],
    ) => {
      meteringSpy(input);
      return actual.withAgentRuntimeUsageMetering(input);
    },
  };
});

vi.mock("@/lib/providers/organization-language-model", () => ({
  resolveHyperlocaliseAgentLanguageModel: resolveHyperlocaliseAgentLanguageModelMock,
}));

vi.mock("@/lib/ai/ai-policy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/ai-policy")>()),
  readAiDisabledBy: vi.fn(async () => null),
}));

vi.mock("@/lib/agent-runtime/tools/registry", () => ({ buildTools: buildToolsMock }));

import { WORKFLOW_AGENT_TIMEOUT } from "@/lib/agent-runtime/subagents/constants";

import { repositoryAgentWorkflow } from "./repository-agent";

const baseTask = {
  id: "task_1",
  source: "github",
  sourceThreadId: "thread_1",
  actor: { sourceUserId: "u1", userId: "user_1" },
  organizationId: "org_1",
  projectId: null,
  workMode: "read_only",
  instructions: "run checks",
  createdAt: "2026-01-01T00:00:00.000Z",
  idempotencyKey: "idem",
} as const;

describe("repositoryAgentWorkflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.mockResolvedValue({ token: "installation-token" });
    installCommandMock.mockResolvedValue({ exitCode: 0 });
    createMock.mockResolvedValue({ name: "sbx_1", runCommand: installCommandMock });
    generateMock.mockResolvedValue({ text: "done" });
    getInstallationOctokitMock.mockResolvedValue({ auth: authMock });
    getMock.mockResolvedValue({ stop: stopMock });
    stopMock.mockResolvedValue(undefined);
  });

  it("returns success state with source target and workflowRunId", async () => {
    const result = await repositoryAgentWorkflow(baseTask as never);

    expect(toolLoopAgentCtor).toHaveBeenCalledWith(
      expect.objectContaining({
        instructions: "sys",
        timeout: WORKFLOW_AGENT_TIMEOUT,
        runtimeContext: { sandboxId: null, repositoryTaskId: "task_1" },
      }),
    );
    expect(generateMock).toHaveBeenCalledWith({
      messages: [{ role: "user", content: "run checks" }],
    });
    expect(result).toEqual({
      ok: true,
      workflowRunId: "run_123",
      sourceReplyTarget: { source: "github", threadId: "thread_1" },
      summary: "done",
    });
  });

  it("answers in the pull request thread where the person asked", async () => {
    await repositoryAgentWorkflow(baseTask as never);
    expect(postGitHubRepositoryAnswerMock).toHaveBeenCalledWith({
      organizationId: "org_1",
      sourceThreadId: "thread_1",
      text: "done",
    });

    // The reason stays out of the pull request, which people outside the workspace can read.
    generateMock.mockRejectedValueOnce(new Error("tool failed"));
    await repositoryAgentWorkflow(baseTask as never);
    expect(postGitHubRepositoryAnswerMock).toHaveBeenLastCalledWith({
      organizationId: "org_1",
      sourceThreadId: "thread_1",
      text: expect.stringContaining("I could not finish this request."),
    });
  });

  it("leaves the answer of other sources to their own channel", async () => {
    await repositoryAgentWorkflow({ ...baseTask, source: "slack" } as never);
    expect(postGitHubRepositoryAnswerMock).not.toHaveBeenCalled();
  });

  it("runs on the workspace's own model when it has one", async () => {
    const ownModel = { modelId: "claude-sonnet-5" };
    resolveHyperlocaliseAgentLanguageModelMock.mockResolvedValueOnce({
      model: ownModel,
      source: "anthropic",
      modelId: "anthropic/claude-sonnet-5",
    });

    await repositoryAgentWorkflow(baseTask as never);

    expect(resolveHyperlocaliseAgentLanguageModelMock).toHaveBeenCalledWith({
      capability: "coding",
      organizationId: "org_1",
      projectId: null,
    });
    expect(toolLoopAgentCtor).toHaveBeenCalledWith(expect.objectContaining({ model: ownModel }));
    expect(meteringSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        aiCreditModelId: "anthropic/claude-sonnet-5",
        aiCreditCredentialSource: "byok",
      }),
    );
  });

  it("fails without running the agent when the workspace key cannot be loaded", async () => {
    resolveHyperlocaliseAgentLanguageModelMock.mockRejectedValueOnce(
      new Error("organization provider credential is incomplete"),
    );

    const result = await repositoryAgentWorkflow(baseTask as never);

    expect(toolLoopAgentCtor).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: false,
      error: "organization provider credential is incomplete",
    });
  });

  it("cleans up disposable sandbox runs", async () => {
    await repositoryAgentWorkflow({
      ...baseTask,
      githubContext: { resolved: true, installationId: 1, repositoryFullName: "acme/repo" },
    } as never);

    expect(getInstallationOctokitMock).toHaveBeenCalledWith(1);
    expect(authMock).toHaveBeenCalledWith({ type: "installation" });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        image: "vercel/sandbox/node:26",
        source: expect.objectContaining({
          password: "installation-token",
          username: "x-access-token",
        }),
      }),
    );
    expect(installCommandMock).toHaveBeenCalledWith({
      cmd: "sh",
      args: ["-c", expect.stringContaining("apt-get update && apt-get install -y ripgrep")],
      sudo: true,
    });
    expect(stopMock).toHaveBeenCalledTimes(1);
  });

  it("allows a larger repo task tool-call budget", async () => {
    await repositoryAgentWorkflow(baseTask as never);

    const options = toolLoopAgentCtor.mock.calls[0]?.[0] as unknown as {
      stopWhen: Array<(step: { steps: unknown[] }) => boolean>;
    };
    const shouldStop = options.stopWhen[0];

    expect(shouldStop({ steps: Array.from({ length: 19 }) })).toBe(false);
    expect(shouldStop({ steps: Array.from({ length: 20 }) })).toBe(true);
  });

  it("uses member permissions when the task actor role is unresolved", async () => {
    await repositoryAgentWorkflow(baseTask as never);

    expect(buildToolsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "task_1",
        workflowRunId: "run_123",
        organizationId: "org_1",
        localUserId: "user_1",
        membershipRole: "member",
        projectId: null,
        workMode: "read_only",
        repositorySource: "github",
        actor: baseTask.actor,
        sandboxId: null,
        githubContext: null,
      }),
    );
  });

  it("runs read-only repository context lookup for external actors without linked users", async () => {
    const result = await repositoryAgentWorkflow({
      ...baseTask,
      actor: { sourceUserId: "u1" },
    } as never);

    expect(result).toMatchObject({
      ok: true,
      workflowRunId: "run_123",
      sourceReplyTarget: { source: "github", threadId: "thread_1" },
      summary: "done",
    });
    expect(buildToolsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        localUserId: "repository_agent",
        workMode: "read_only",
      }),
    );
  });

  it.each([
    ["slack", "slack"],
    ["github", "github"],
    ["chat_ui", "web"],
  ] as const)("maps %s tasks to %s agent instructions", async (source, surface) => {
    await repositoryAgentWorkflow({ ...baseTask, source } as never);

    expect(buildHyperlocaliseAgentInstructionsMock).toHaveBeenCalledWith(
      expect.objectContaining({ surface }),
    );
  });

  it("adds read-only guidance to read-only repo workflows", async () => {
    await repositoryAgentWorkflow({
      ...baseTask,
      githubContext: { resolved: true, installationId: 1, repositoryFullName: "acme/repo" },
    } as never);

    expect(buildHyperlocaliseAgentInstructionsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        additionalInstructions: expect.stringContaining(
          "This workflow is read-only. Gather repository context",
        ),
      }),
    );
  });

  it("captures failures from tool execution", async () => {
    generateMock.mockRejectedValueOnce(new Error("tool failed"));

    const result = await repositoryAgentWorkflow(baseTask as never);

    expect(result.ok).toBe(false);
    expect(result.error).toContain("tool failed");
  });

  it("cleans up read-only sandbox runs", async () => {
    await repositoryAgentWorkflow({
      ...baseTask,
      workMode: "read_only",
      githubContext: { resolved: true, installationId: 1, repositoryFullName: "acme/repo" },
    } as never);

    expect(stopMock).toHaveBeenCalledTimes(1);
  });

  it("passes repository context fields to tools when github context is resolved", async () => {
    await repositoryAgentWorkflow({
      ...baseTask,
      actor: { sourceUserId: "u1", userId: "user_admin", role: "admin" },
      workMode: "read_only",
      githubContext: {
        resolved: true,
        installationId: 1,
        repositoryFullName: "acme/repo",
        branch: "main",
      },
    } as never);

    expect(buildToolsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "task_1",
        workflowRunId: "run_123",
        organizationId: "org_1",
        localUserId: "user_admin",
        membershipRole: "admin",
        projectId: null,
        workMode: "read_only",
        repositorySource: "github",
        actor: { sourceUserId: "u1", userId: "user_admin", role: "admin" },
        sandboxId: "sbx_1",
        githubContext: {
          resolved: true,
          installationId: 1,
          repositoryFullName: "acme/repo",
          branch: "main",
        },
      }),
    );
  });

  it("preserves the structured result when cleanup fails", async () => {
    stopMock.mockRejectedValueOnce(new Error("cleanup failed"));

    const result = await repositoryAgentWorkflow({
      ...baseTask,
      githubContext: { resolved: true, installationId: 1, repositoryFullName: "acme/repo" },
    } as never);

    expect(result).toEqual({
      ok: true,
      workflowRunId: "run_123",
      sourceReplyTarget: { source: "github", threadId: "thread_1" },
      summary: "done",
    });
    expect(stopMock).toHaveBeenCalledTimes(1);
  });
});
