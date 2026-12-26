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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  classifyConversationMock,
  createConversationToolLoopAgentMock,
  loadInteractionModelMessagesMock,
  resolveConversationRepositoryGitHubContextMock,
  resolveConversationRepositoryGitLabContextMock,
  createRepositorySandboxMock,
  createGitlabRepositorySandboxMock,
  isRepositorySandboxAvailableMock,
  resolveOrganizationHasTmsIntegrationMock,
  resolveWorkspaceVisualMockFlagMock,
  getOrganizationRepositoryConnectorConfigMock,
  resolveHyperlocaliseAgentLanguageModelMock,
  resolveGitLabPipesWorkosUserIdMock,
  getGitLabConnectionMock,
  loadGitLabConnectionCredentialsMock,
  resolveConversationRepositoryBitbucketContextMock,
  keepBitbucketContextIfConnectedMock,
  createBitbucketRepositorySandboxMock,
  resolveBitbucketCredentialOwnerMock,
} = vi.hoisted(() => ({
  classifyConversationMock: vi.fn(),
  createConversationToolLoopAgentMock: vi.fn(() => ({ stream: vi.fn() })),
  loadInteractionModelMessagesMock: vi.fn(),
  resolveConversationRepositoryGitHubContextMock: vi.fn(),
  resolveConversationRepositoryGitLabContextMock: vi.fn(),
  createRepositorySandboxMock: vi.fn(),
  createGitlabRepositorySandboxMock: vi.fn(),
  isRepositorySandboxAvailableMock: vi.fn(async () => true),
  resolveOrganizationHasTmsIntegrationMock: vi.fn(),
  resolveWorkspaceVisualMockFlagMock: vi.fn(),
  getOrganizationRepositoryConnectorConfigMock: vi.fn(
    async (): Promise<Record<string, unknown> | null> => null,
  ),
  resolveHyperlocaliseAgentLanguageModelMock: vi.fn(async () => ({
    model: "org-model",
    source: "gateway" as const,
    modelId: "openai/gpt-6-luna",
  })),
  resolveGitLabPipesWorkosUserIdMock: vi.fn(async () => "user_workos"),
  getGitLabConnectionMock: vi.fn(async (..._args: unknown[]): Promise<unknown> => null),
  loadGitLabConnectionCredentialsMock: vi.fn(async (..._args: unknown[]): Promise<unknown> => null),
  resolveConversationRepositoryBitbucketContextMock: vi.fn(
    async (..._args: unknown[]): Promise<unknown> => ({ status: "not_applicable" }),
  ),
  keepBitbucketContextIfConnectedMock: vi.fn(
    async (input: { context?: unknown }): Promise<unknown> => input.context ?? null,
  ),
  createBitbucketRepositorySandboxMock: vi.fn(),
  resolveBitbucketCredentialOwnerMock: vi.fn(
    async (..._args: unknown[]): Promise<string | null> => "bitbucket-connection:user_admin",
  ),
}));

vi.mock("@/lib/env", () => ({
  env: {
    OPENAI_API_KEY: "test-openai-key",
  },
}));

vi.mock("./hyperlocalise-agent", () => ({
  classifyConversation: classifyConversationMock,
  createConversationToolLoopAgent: createConversationToolLoopAgentMock,
  loadInteractionModelMessages: loadInteractionModelMessagesMock,
  getRecentUserConversationText: vi.fn((_messages: unknown[], latestText: string) => latestText),
  replaceLastUserMessage: vi.fn(
    (messages: Array<{ role: string; content: string }>, text: string) => [
      ...messages.slice(0, -1),
      { role: "user", content: text },
    ],
  ),
  shouldAttemptRepositoryContextResolution: vi.fn(
    ({ classification }: { classification: { needsRepositoryTools: boolean } }) =>
      classification.needsRepositoryTools,
  ),
  shouldRequireRepositoryContextClarification: vi.fn(
    (
      classification: {
        needsRepositoryTools: boolean;
        shouldAskForRepositoryClarification: boolean;
      },
      input?: { repositoryContextStatus?: string },
    ) =>
      (input?.repositoryContextStatus === "unresolved" && classification.needsRepositoryTools) ||
      classification.shouldAskForRepositoryClarification,
  ),
}));

vi.mock("@/lib/providers/organization-language-model", () => ({
  resolveHyperlocaliseAgentLanguageModel: resolveHyperlocaliseAgentLanguageModelMock,
}));

vi.mock("@/lib/agents/repository-context", () => ({
  buildRepositoryGitHubContextInstructions: vi.fn(() => "resolved-context"),
  getOrganizationRepositoryConnectorConfig: getOrganizationRepositoryConnectorConfigMock,
  resolveConversationRepositoryGitHubContext: resolveConversationRepositoryGitHubContextMock,
}));

vi.mock("@/lib/gitlab/repository-context", () => ({
  buildRepositoryGitLabContextInstructions: vi.fn(() => "resolved-gitlab-context"),
  resolveConversationRepositoryGitLabContext: resolveConversationRepositoryGitLabContextMock,
}));

vi.mock("@/lib/gitlab/gitlab-repository-sandbox", () => ({
  createGitlabRepositorySandbox: createGitlabRepositorySandboxMock,
}));

vi.mock("@/lib/gitlab/connections", () => ({
  getGitLabConnection: (...args: unknown[]) => getGitLabConnectionMock(...args),
  loadGitLabConnectionCredentials: (...args: unknown[]) =>
    loadGitLabConnectionCredentialsMock(...args),
}));

vi.mock("@/lib/gitlab/pipes", () => ({
  resolveGitLabPipesWorkosUserId: resolveGitLabPipesWorkosUserIdMock,
}));

vi.mock("@/lib/bitbucket/repository-context", () => ({
  buildRepositoryBitbucketContextInstructions: vi.fn(() => "resolved-bitbucket-context"),
  keepBitbucketContextIfConnected: (input: { context?: unknown }) =>
    keepBitbucketContextIfConnectedMock(input),
  resolveConversationRepositoryBitbucketContext: (...args: unknown[]) =>
    resolveConversationRepositoryBitbucketContextMock(...args),
}));

vi.mock("@/lib/bitbucket/bitbucket-repository-sandbox", () => ({
  createBitbucketRepositorySandbox: createBitbucketRepositorySandboxMock,
}));

vi.mock("@/lib/bitbucket/pipes", () => ({
  resolveBitbucketCredentialOwner: (...args: unknown[]) =>
    resolveBitbucketCredentialOwnerMock(...args),
}));

vi.mock("@/lib/agent-runtime/workspaces/repository-sandbox", () => ({
  createRepositorySandbox: createRepositorySandboxMock,
  isRepositorySandboxAvailable: isRepositorySandboxAvailableMock,
  stopRepositorySandbox: vi.fn(),
}));

vi.mock("../skills/conversation-tms-integration", () => ({
  resolveOrganizationHasTmsIntegration: resolveOrganizationHasTmsIntegrationMock,
}));

vi.mock("@/lib/flags/workspace-flags", () => ({
  resolveWorkspaceVisualMockFlag: resolveWorkspaceVisualMockFlagMock,
}));

vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return {
    createLogger: vi.fn(() => createTestLogger()),
    serializeErrorForLog: vi.fn((error: unknown) => ({ error })),
  };
});

import {
  buildFileTranslationInstructions,
  getOrCreateConversationBitbucketRepositorySandbox,
  getOrCreateConversationGitlabRepositorySandbox,
  getOrCreateConversationRepositorySandbox,
  prepareConversationAgentTurn,
  REPOSITORY_ACCESS_CONTENTION_FOLLOW_UP,
  resolveConversationRepositoryContext,
  resolveVirtualAttachedProjectContext,
} from "./conversation-turn";
import { err, ok } from "@/lib/primitives/result/results";

loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(null));

const baseClassification = {
  needsRepositoryTools: false,
  requiresPullRequest: false,
  shouldAskForRepositoryClarification: false,
  continuesRepositoryThread: false,
  currentMessageSpecifiesRepository: false,
  confidence: 0.9,
};

describe("buildFileTranslationInstructions", () => {
  it("lists image and video formats for chat file translation jobs", () => {
    const instructions = buildFileTranslationInstructions();
    expect(instructions).toContain("png");
    expect(instructions).toContain("jpeg");
    expect(instructions).toContain("webp");
    expect(instructions).toContain("mp4");
    expect(instructions).toContain("localizes the image or video asset");
    expect(instructions).toContain("3–30 seconds");
  });
});

describe("conversation repository sandbox reuse", () => {
  const githubContext = {
    resolved: true as const,
    installationId: 42,
    repositoryFullName: "acme/web",
  };
  const repositoryContextKey = JSON.stringify({
    installationId: githubContext.installationId,
    repositoryFullName: githubContext.repositoryFullName,
    pullRequestNumber: null,
    branch: null,
    commitSha: null,
    commentId: null,
  });
  const repositorySession = {
    repositoryGitHubContext: githubContext,
    repositorySandboxSession: {
      sandboxId: "sandbox_stored",
      repositoryContextKey,
      createdAt: "2026-07-01T12:00:00.000Z",
      lastUsedAt: "2026-07-01T12:00:00.000Z",
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    isRepositorySandboxAvailableMock.mockResolvedValue(true);
  });

  it("reuses a matching stored sandbox only after it passes the availability probe", async () => {
    const result = await getOrCreateConversationRepositorySandbox({
      conversationId: "conv_123",
      surface: "slack",
      githubContext,
      repositorySession,
    });

    expect(isRepositorySandboxAvailableMock).toHaveBeenCalledWith("sandbox_stored");
    expect(createRepositorySandboxMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      sandboxId: "sandbox_stored",
      sandboxCreated: false,
      staleSandboxId: null,
    });
  });

  it("replaces a matching stored sandbox when the provider no longer has it", async () => {
    isRepositorySandboxAvailableMock.mockResolvedValueOnce(false);
    createRepositorySandboxMock.mockResolvedValueOnce("sandbox_replacement");

    const result = await getOrCreateConversationRepositorySandbox({
      conversationId: "conv_123",
      surface: "slack",
      githubContext,
      repositorySession,
    });

    expect(createRepositorySandboxMock).toHaveBeenCalledWith(githubContext);
    expect(result).toMatchObject({
      sandboxId: "sandbox_replacement",
      sandboxCreated: true,
      staleSandboxId: "sandbox_stored",
      updatedSession: {
        repositorySandboxSession: {
          sandboxId: "sandbox_replacement",
          repositoryContextKey,
        },
      },
    });
  });
});

describe("conversation gitlab repository sandbox reuse", () => {
  const gitlabContext = {
    resolved: true as const,
    provider: "gitlab" as const,
    projectId: 11,
    repositoryFullName: "acme/web",
    httpUrlToRepo: "https://gitlab.com/acme/web.git",
  };
  const repositoryContextKey = JSON.stringify({
    provider: "gitlab",
    projectId: gitlabContext.projectId,
    repositoryFullName: gitlabContext.repositoryFullName,
    mergeRequestIid: null,
    branch: null,
    commitSha: null,
  });
  const repositorySession = {
    repositoryGitLabContext: gitlabContext,
    repositorySandboxSession: {
      sandboxId: "sandbox_gitlab_stored",
      repositoryContextKey,
      credentialOwnerWorkosUserId: "user_workos",
      createdAt: "2026-07-01T12:00:00.000Z",
      lastUsedAt: "2026-07-01T12:00:00.000Z",
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    isRepositorySandboxAvailableMock.mockResolvedValue(true);
    resolveGitLabPipesWorkosUserIdMock.mockResolvedValue("user_workos");
    getGitLabConnectionMock.mockResolvedValue(null);
  });

  describe("with a workspace's own server", () => {
    const connectionId = "11111111-1111-4111-8111-111111111111";
    const serverOwner = `gitlab-connection:${connectionId}:https://git.acme.example:2026-11-03T00:00:00.000Z`;
    const serverSession = {
      ...repositorySession,
      repositorySandboxSession: {
        ...repositorySession.repositorySandboxSession,
        credentialOwnerWorkosUserId: serverOwner,
      },
    };
    const run = () =>
      getOrCreateConversationGitlabRepositorySandbox({
        conversationId: "conv_123",
        surface: "web",
        gitlabContext,
        repositorySession: serverSession,
        organizationId: "org_123",
        localUserId: "user_123",
      });

    it("reuses the clone while the connection is unchanged", async () => {
      getGitLabConnectionMock.mockResolvedValue({
        id: connectionId,
        serverUrl: "https://git.acme.example",
        updatedAt: "2026-11-03T00:00:00.000Z",
      });

      const result = await run();

      expect(createGitlabRepositorySandboxMock).not.toHaveBeenCalled();
      expect(result).toMatchObject({ sandboxId: "sandbox_gitlab_stored", sandboxCreated: false });
    });

    it("clones again once the connection is saved again", async () => {
      getGitLabConnectionMock.mockResolvedValue({
        id: connectionId,
        serverUrl: "https://git.acme.example",
        updatedAt: "2026-11-03T00:05:00.000Z",
      });
      createGitlabRepositorySandboxMock.mockResolvedValueOnce("sandbox_gitlab_new");

      const result = await run();

      expect(result).toMatchObject({
        sandboxId: "sandbox_gitlab_new",
        sandboxCreated: true,
        updatedSession: {
          repositorySandboxSession: {
            credentialOwnerWorkosUserId: `gitlab-connection:${connectionId}:https://git.acme.example:2026-11-03T00:05:00.000Z`,
          },
        },
      });
    });
  });

  it("reuses a matching stored gitlab sandbox after the availability probe", async () => {
    const result = await getOrCreateConversationGitlabRepositorySandbox({
      conversationId: "conv_123",
      surface: "web",
      gitlabContext,
      repositorySession,
      organizationId: "org_123",
      localUserId: "user_123",
    });

    expect(resolveGitLabPipesWorkosUserIdMock).toHaveBeenCalledWith({
      workosUserId: undefined,
      localUserId: "user_123",
    });
    expect(isRepositorySandboxAvailableMock).toHaveBeenCalledWith("sandbox_gitlab_stored");
    expect(createGitlabRepositorySandboxMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      sandboxId: "sandbox_gitlab_stored",
      sandboxCreated: false,
      staleSandboxId: null,
    });
  });

  it("creates a gitlab sandbox when the stored sandbox is missing", async () => {
    isRepositorySandboxAvailableMock.mockResolvedValueOnce(false);
    createGitlabRepositorySandboxMock.mockResolvedValueOnce("sandbox_gitlab_new");

    const result = await getOrCreateConversationGitlabRepositorySandbox({
      conversationId: "conv_123",
      surface: "web",
      gitlabContext,
      repositorySession,
      organizationId: "org_123",
      localUserId: "user_123",
    });

    expect(createGitlabRepositorySandboxMock).toHaveBeenCalledWith({
      localOrganizationId: "org_123",
      workosUserId: "user_workos",
      gitlabContext,
    });
    expect(result).toMatchObject({
      sandboxId: "sandbox_gitlab_new",
      sandboxCreated: true,
      staleSandboxId: "sandbox_gitlab_stored",
      updatedSession: {
        repositorySandboxSession: {
          sandboxId: "sandbox_gitlab_new",
          repositoryContextKey,
          credentialOwnerWorkosUserId: "user_workos",
        },
      },
    });
  });

  it("creates a gitlab sandbox when the stored credential owner differs", async () => {
    createGitlabRepositorySandboxMock.mockResolvedValueOnce("sandbox_gitlab_other_owner");

    const result = await getOrCreateConversationGitlabRepositorySandbox({
      conversationId: "conv_123",
      surface: "web",
      gitlabContext,
      repositorySession: {
        ...repositorySession,
        repositorySandboxSession: {
          ...repositorySession.repositorySandboxSession,
          credentialOwnerWorkosUserId: "user_other",
        },
      },
      organizationId: "org_123",
      localUserId: "user_123",
    });

    expect(isRepositorySandboxAvailableMock).not.toHaveBeenCalled();
    expect(createGitlabRepositorySandboxMock).toHaveBeenCalledWith({
      localOrganizationId: "org_123",
      workosUserId: "user_workos",
      gitlabContext,
    });
    expect(result).toMatchObject({
      sandboxId: "sandbox_gitlab_other_owner",
      sandboxCreated: true,
      staleSandboxId: "sandbox_gitlab_stored",
    });
  });

  it("creates a gitlab sandbox when the stored credential owner is missing", async () => {
    createGitlabRepositorySandboxMock.mockResolvedValueOnce("sandbox_gitlab_legacy");

    const result = await getOrCreateConversationGitlabRepositorySandbox({
      conversationId: "conv_123",
      surface: "web",
      gitlabContext,
      repositorySession: {
        ...repositorySession,
        repositorySandboxSession: {
          sandboxId: "sandbox_gitlab_stored",
          repositoryContextKey,
          createdAt: "2026-07-01T12:00:00.000Z",
          lastUsedAt: "2026-07-01T12:00:00.000Z",
        },
      },
      organizationId: "org_123",
      localUserId: "user_123",
    });

    expect(isRepositorySandboxAvailableMock).not.toHaveBeenCalled();
    expect(createGitlabRepositorySandboxMock).toHaveBeenCalledWith({
      localOrganizationId: "org_123",
      workosUserId: "user_workos",
      gitlabContext,
    });
    expect(result).toMatchObject({
      sandboxId: "sandbox_gitlab_legacy",
      sandboxCreated: true,
      staleSandboxId: "sandbox_gitlab_stored",
    });
  });
});

describe("resolveVirtualAttachedProjectContext", () => {
  it("recovers Crowdin provider metadata from live encoded project ids", () => {
    expect(resolveVirtualAttachedProjectContext("ext:crowdin:42")).toEqual({
      projectId: "ext:crowdin:42",
      projectSource: "external_tms",
      externalProviderKind: "crowdin",
    });
  });

  it("returns projectId only for unknown non-database ids", () => {
    expect(resolveVirtualAttachedProjectContext("missing-project")).toEqual({
      projectId: "missing-project",
    });
  });
});

describe("conversation turn preparation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    classifyConversationMock.mockResolvedValue(baseClassification);
    loadInteractionModelMessagesMock.mockResolvedValue([
      { role: "user", content: "what's the progress of HL test project?" },
    ]);
    resolveOrganizationHasTmsIntegrationMock.mockResolvedValue(true);
    resolveWorkspaceVisualMockFlagMock.mockResolvedValue(false);
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "not_applicable",
    });
    resolveConversationRepositoryGitLabContextMock.mockResolvedValue({
      status: "not_applicable",
    });
  });

  it("runs the shared agent for web chat without requiring attachments", async () => {
    const reportToolProgress = vi.fn();
    const result = await prepareConversationAgentTurn({
      surface: "web",
      conversationId: "conv_123",
      organizationId: "org_123",
      localUserId: "user_123",
      membershipRole: "admin",
      projectId: null,
      messageText: "what's the progress of HL test project?",
      hasTranslationAttachments: false,
      reportToolProgress,
      knowledgeMemoryEnabled: true,
      db: {} as never,
    });

    expect(result.clarificationFollowUp).toBeNull();
    expect(resolveHyperlocaliseAgentLanguageModelMock).toHaveBeenCalledOnce();
    expect(resolveHyperlocaliseAgentLanguageModelMock).toHaveBeenCalledWith({
      organizationId: "org_123",
      projectId: null,
    });
    expect(classifyConversationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        knowledgeMemoryEnabled: true,
        model: "org-model",
      }),
    );
    expect(createConversationToolLoopAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: "web",
        hasFileAttachments: false,
        hasTmsIntegration: true,
        languageModel: {
          model: "org-model",
          source: "gateway",
          modelId: "openai/gpt-6-luna",
        },
        toolContext: expect.objectContaining({
          reportToolProgress,
          knowledgeMemoryEnabled: true,
          glossarySearchEnabled: false,
        }),
      }),
    );
  });

  it("returns clarification follow-up when repository context is required but unresolved", async () => {
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "unresolved",
      context: {
        resolved: false,
        reason: "missing repository",
        hint: "send a repo",
      },
      followUp: "Which GitHub repository should I search?",
    });

    const result = await resolveConversationRepositoryContext({
      surface: "web",
      organizationId: "org_123",
      projectId: null,
      conversationText: "where is the login copy?",
      classification: {
        ...baseClassification,
        needsRepositoryTools: true,
        shouldAskForRepositoryClarification: true,
      },
      repositorySession: null,
    });

    expect(result.clarificationFollowUp).toBe("Which GitHub repository should I search?");
  });

  it("returns clarification follow-up when repository tools are needed even if the classifier did not ask", async () => {
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "unresolved",
      context: {
        resolved: false,
        reason:
          "Multiple GitHub repositories are enabled and the request did not identify which one to use.",
        hint: "Reply with owner/repository",
      },
      followUp:
        "Multiple GitHub repositories are enabled for this workspace: `acme/web`, `acme/api`. Which repository should I use?",
    });

    const result = await resolveConversationRepositoryContext({
      surface: "web",
      organizationId: "org_123",
      projectId: null,
      conversationText: 'What is the context of "Email agent"?',
      classification: {
        ...baseClassification,
        needsRepositoryTools: true,
        shouldAskForRepositoryClarification: false,
      },
      repositorySession: null,
    });

    expect(result.clarificationFollowUp).toContain("Which repository should I use?");
  });

  it("does not load Slack connector config for web repository resolution", async () => {
    getOrganizationRepositoryConnectorConfigMock.mockResolvedValue({
      repository: { github: { defaultRepositoryFullName: "acme/web" } },
    });
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "not_applicable",
    });

    await resolveConversationRepositoryContext({
      surface: "web",
      organizationId: "org_123",
      projectId: null,
      conversationText: "where is the login copy?",
      classification: {
        ...baseClassification,
        needsRepositoryTools: true,
      },
      repositorySession: null,
    });

    expect(getOrganizationRepositoryConnectorConfigMock).not.toHaveBeenCalled();
    expect(resolveConversationRepositoryGitHubContextMock).toHaveBeenCalledWith(
      expect.objectContaining({ connectorConfig: null }),
    );
  });

  it("loads Slack connector config for slack when none is provided", async () => {
    getOrganizationRepositoryConnectorConfigMock.mockResolvedValue({
      repository: { github: { defaultRepositoryFullName: "acme/web" } },
    });
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "not_applicable",
    });

    await resolveConversationRepositoryContext({
      surface: "slack",
      organizationId: "org_123",
      projectId: null,
      conversationText: "where is the login copy?",
      classification: {
        ...baseClassification,
        needsRepositoryTools: true,
      },
      repositorySession: null,
    });

    expect(getOrganizationRepositoryConnectorConfigMock).toHaveBeenCalledWith("org_123");
    expect(resolveConversationRepositoryGitHubContextMock).toHaveBeenCalledWith(
      expect.objectContaining({
        connectorConfig: {
          repository: { github: { defaultRepositoryFullName: "acme/web" } },
        },
      }),
    );
  });

  it("creates a sandbox when repository context resolves", async () => {
    const githubContext = {
      resolved: true as const,
      installationId: 42,
      repositoryFullName: "acme/web",
    };
    classifyConversationMock.mockResolvedValue({
      ...baseClassification,
      needsRepositoryTools: true,
    });
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "resolved",
      source: "single_installed_repository",
      context: githubContext,
    });
    createRepositorySandboxMock.mockResolvedValue("sandbox_123");

    const result = await prepareConversationAgentTurn({
      surface: "web",
      conversationId: "conv_123",
      organizationId: "org_123",
      localUserId: "user_123",
      membershipRole: "admin",
      projectId: null,
      messageText: "where is the login copy?",
      hasTranslationAttachments: false,
      db: {} as never,
    });

    expect(createRepositorySandboxMock).toHaveBeenCalledWith(githubContext);
    expect(createConversationToolLoopAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toolContext: expect.objectContaining({
          sandboxId: "sandbox_123",
          repositorySource: "chat_ui",
        }),
      }),
    );
    expect(result.updatedRepositorySession?.repositorySandboxSession?.sandboxId).toBe(
      "sandbox_123",
    );
  });

  it("passes a chat UI actor when visual-mock enables repository writes", async () => {
    const githubContext = {
      resolved: true as const,
      installationId: 42,
      repositoryFullName: "acme/web",
    };
    classifyConversationMock.mockResolvedValue({
      ...baseClassification,
      needsRepositoryTools: true,
    });
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "resolved",
      source: "single_installed_repository",
      context: githubContext,
    });
    createRepositorySandboxMock.mockResolvedValue("sandbox_123");
    resolveWorkspaceVisualMockFlagMock.mockResolvedValue(true);

    await prepareConversationAgentTurn({
      surface: "web",
      conversationId: "conv_123",
      organizationId: "org_123",
      localUserId: "user_123",
      membershipRole: "admin",
      projectId: null,
      messageText: "mock the checkout screen",
      hasTranslationAttachments: false,
      db: {} as never,
    });

    expect(createConversationToolLoopAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toolContext: expect.objectContaining({
          sandboxId: "sandbox_123",
          repositorySource: "chat_ui",
          workMode: "write",
          actor: {
            sourceUserId: "user_123",
            userId: "user_123",
            role: "admin",
          },
        }),
      }),
    );
  });

  it("keeps the latest lookup target as the active agent-facing message", async () => {
    const githubContext = {
      resolved: true as const,
      installationId: 42,
      repositoryFullName: "acme/web",
    };
    loadInteractionModelMessagesMock.mockResolvedValue([
      { role: "user", content: 'What is the context of "Knowledge"?' },
      { role: "assistant", content: "Knowledge is a sidebar item." },
      { role: "user", content: 'What is the context of "Dashboard"?' },
    ]);
    classifyConversationMock.mockResolvedValue({
      ...baseClassification,
      needsRepositoryTools: true,
      continuesRepositoryThread: true,
    });
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "resolved",
      source: "single_installed_repository",
      context: githubContext,
    });
    createRepositorySandboxMock.mockResolvedValue("sandbox_123");

    const result = await prepareConversationAgentTurn({
      surface: "web",
      conversationId: "conv_123",
      organizationId: "org_123",
      localUserId: "user_123",
      membershipRole: "admin",
      projectId: null,
      messageText: 'What is the context of "Dashboard"?',
      hasTranslationAttachments: false,
      db: {} as never,
    });

    expect(result.chatMessages.at(-1)).toEqual({
      role: "user",
      content: 'What is the context of "Dashboard"?',
    });
    expect(result.chatMessages.at(-1)?.content).not.toContain("Knowledge");
  });

  it("gives the agent the focused string but classifies the person's own words", async () => {
    loadInteractionModelMessagesMock.mockResolvedValue([
      { role: "user", content: "Is this formal?" },
    ]);

    const result = await prepareConversationAgentTurn({
      surface: "web",
      conversationId: "conv_123",
      organizationId: "org_123",
      localUserId: "user_123",
      membershipRole: "admin",
      projectId: null,
      messageText: "Is this formal?",
      pageContext: {
        kind: "content-editor-segment",
        sourceText: "Welcome back",
        sourcePath: "acme/web.json",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
      },
      hasTranslationAttachments: false,
      db: {} as never,
    });

    const sent = result.chatMessages.at(-1)?.content;
    expect(sent).toContain("Is this formal?");
    expect(sent).toContain('Source string: "Welcome back"');
    expect(sent).toContain('Target language: "fr-FR"');
    expect(JSON.stringify(classifyConversationMock.mock.calls)).not.toContain("Welcome back");
  });

  it("skips creating a sandbox when only a committed sandbox may be reused", async () => {
    const storedContext = {
      resolved: true as const,
      installationId: 42,
      repositoryFullName: "acme/web",
    };
    const requestedContext = {
      resolved: true as const,
      installationId: 99,
      repositoryFullName: "acme/other",
    };
    classifyConversationMock.mockResolvedValue({
      ...baseClassification,
      needsRepositoryTools: true,
      currentMessageSpecifiesRepository: true,
    });
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "resolved",
      source: "single_installed_repository",
      context: requestedContext,
    });

    const result = await prepareConversationAgentTurn({
      surface: "web",
      conversationId: "conv_123",
      organizationId: "org_123",
      localUserId: "user_123",
      membershipRole: "admin",
      projectId: null,
      messageText: "search acme/other",
      hasTranslationAttachments: false,
      repositorySession: {
        repositoryGitHubContext: storedContext,
        repositorySandboxSession: {
          sandboxId: "sandbox_committed",
          repositoryContextKey: JSON.stringify({
            installationId: storedContext.installationId,
            repositoryFullName: storedContext.repositoryFullName,
            pullRequestNumber: null,
            branch: null,
            commitSha: null,
            commentId: null,
          }),
          createdAt: "2026-07-01T12:00:00.000Z",
          lastUsedAt: "2026-07-01T12:00:00.000Z",
        },
      },
      reuseCommittedRepositorySandboxOnly: true,
      db: {} as never,
    });

    expect(createRepositorySandboxMock).not.toHaveBeenCalled();
    expect(createConversationToolLoopAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toolContext: expect.not.objectContaining({
          sandboxId: expect.anything(),
        }),
        additionalInstructions: expect.not.stringContaining("Repository read tools are available"),
      }),
    );
    expect(result.clarificationFollowUp).toBe(REPOSITORY_ACCESS_CONTENTION_FOLLOW_UP);
    expect(result.updatedRepositorySession?.repositorySandboxSession?.sandboxId).toBe(
      "sandbox_committed",
    );
  });

  it("creates a gitlab sandbox when gitlab repository context resolves", async () => {
    const gitlabContext = {
      resolved: true as const,
      provider: "gitlab" as const,
      projectId: 11,
      repositoryFullName: "acme/platform/web",
      httpUrlToRepo: "https://gitlab.com/acme/platform/web.git",
      branch: "main",
    };
    classifyConversationMock.mockResolvedValue({
      ...baseClassification,
      needsRepositoryTools: true,
    });
    resolveConversationRepositoryGitLabContextMock.mockResolvedValue({
      status: "resolved",
      context: gitlabContext,
    });
    createGitlabRepositorySandboxMock.mockResolvedValue("sandbox_gitlab");

    const result = await prepareConversationAgentTurn({
      surface: "web",
      conversationId: "conv_123",
      organizationId: "org_123",
      localUserId: "user_123",
      membershipRole: "admin",
      projectId: null,
      messageText: "where is the login copy in https://gitlab.com/acme/platform/web?",
      hasTranslationAttachments: false,
      db: {} as never,
    });

    expect(createGitlabRepositorySandboxMock).toHaveBeenCalledWith({
      localOrganizationId: "org_123",
      workosUserId: "user_workos",
      gitlabContext,
    });
    expect(createConversationToolLoopAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toolContext: expect.objectContaining({
          sandboxId: "sandbox_gitlab",
          gitlabContext,
          githubContext: null,
          workMode: "read_only",
        }),
      }),
    );
    expect(result.updatedRepositorySession?.repositoryGitLabContext).toEqual(gitlabContext);
  });
});

const bitbucketContext = {
  resolved: true as const,
  provider: "bitbucket" as const,
  repositoryUuid: "{repo-uuid}",
  repositoryFullName: "acme/web",
  branch: "main",
};

describe("conversation bitbucket repository context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    classifyConversationMock.mockResolvedValue({
      ...baseClassification,
      needsRepositoryTools: true,
    });
    loadInteractionModelMessagesMock.mockResolvedValue([
      { role: "user", content: "where is Checkout in https://bitbucket.org/acme/web?" },
    ]);
    resolveOrganizationHasTmsIntegrationMock.mockResolvedValue(false);
    resolveWorkspaceVisualMockFlagMock.mockResolvedValue(false);
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({
      status: "not_applicable",
    });
    resolveConversationRepositoryGitLabContextMock.mockResolvedValue({
      status: "not_applicable",
    });
    resolveConversationRepositoryBitbucketContextMock.mockResolvedValue({
      status: "not_applicable",
    });
    keepBitbucketContextIfConnectedMock.mockImplementation(
      async (input: { context?: unknown }) => input.context ?? null,
    );
    resolveBitbucketCredentialOwnerMock.mockResolvedValue("bitbucket-connection:user_admin");
    isRepositorySandboxAvailableMock.mockResolvedValue(true);
  });

  const turnInput = {
    surface: "web" as const,
    conversationId: "conv_123",
    organizationId: "org_123",
    localUserId: "user_123",
    membershipRole: "admin" as const,
    projectId: null,
    messageText: "where is Checkout in https://bitbucket.org/acme/web?",
    hasTranslationAttachments: false,
    db: {} as never,
  };

  it("clones a linked Bitbucket repository and gives the agent read-only tools", async () => {
    resolveConversationRepositoryBitbucketContextMock.mockResolvedValue({
      status: "resolved",
      context: bitbucketContext,
    });
    createBitbucketRepositorySandboxMock.mockResolvedValue("sandbox_bitbucket");
    classifyConversationMock.mockResolvedValue({
      ...baseClassification,
      needsRepositoryTools: true,
      currentMessageSpecifiesRepository: true,
    });

    const result = await prepareConversationAgentTurn({
      ...turnInput,
      repositorySession: {
        repositoryGitLabContext: {
          resolved: true,
          provider: "gitlab",
          projectId: 11,
          repositoryFullName: "acme/old",
          httpUrlToRepo: "https://gitlab.com/acme/old.git",
        },
      },
    });

    expect(resolveConversationRepositoryBitbucketContextMock).toHaveBeenCalledWith({
      organizationId: "org_123",
      text: turnInput.messageText,
    });
    expect(createBitbucketRepositorySandboxMock).toHaveBeenCalledWith({
      localOrganizationId: "org_123",
      bitbucketContext,
    });
    expect(createConversationToolLoopAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        additionalInstructions: expect.stringContaining("resolved-bitbucket-context"),
        toolContext: expect.objectContaining({
          sandboxId: "sandbox_bitbucket",
          bitbucketContext,
          gitlabContext: null,
          githubContext: null,
          workMode: "read_only",
          repositorySource: "chat_ui",
        }),
      }),
    );
    expect(result.updatedRepositorySession).toEqual(
      expect.objectContaining({
        repositoryBitbucketContext: bitbucketContext,
        repositoryGitLabContext: undefined,
        repositoryGitHubContext: undefined,
        repositorySandboxSession: expect.objectContaining({
          sandboxId: "sandbox_bitbucket",
          credentialOwnerWorkosUserId: "bitbucket-connection:user_admin",
        }),
      }),
    );
  });

  it("asks the follow-up when a Bitbucket link can't be opened", async () => {
    resolveConversationRepositoryBitbucketContextMock.mockResolvedValue({
      status: "unresolved",
      followUp: "Bitbucket couldn't be reached just now. Try again shortly.",
    });

    const result = await prepareConversationAgentTurn(turnInput);

    expect(result.clarificationFollowUp).toBe(
      "Bitbucket couldn't be reached just now. Try again shortly.",
    );
    expect(createBitbucketRepositorySandboxMock).not.toHaveBeenCalled();
  });

  it("keeps using a remembered Bitbucket repository on a follow-up", async () => {
    const resolution = await resolveConversationRepositoryContext({
      surface: "web",
      organizationId: "org_123",
      projectId: null,
      conversationText: "and the nearby copy?",
      classification: { ...baseClassification, needsRepositoryTools: true },
      repositorySession: { repositoryBitbucketContext: bitbucketContext },
    });

    expect(resolution.bitbucketContext).toEqual(bitbucketContext);
    expect(resolution.instructions).toContain("resolved-bitbucket-context");
    expect(resolveConversationRepositoryBitbucketContextMock).not.toHaveBeenCalled();
  });

  it("forgets a remembered Bitbucket repository once Bitbucket is disconnected", async () => {
    keepBitbucketContextIfConnectedMock.mockResolvedValue(null);

    const resolution = await resolveConversationRepositoryContext({
      surface: "web",
      organizationId: "org_123",
      projectId: null,
      conversationText: "and the nearby copy?",
      classification: { ...baseClassification, needsRepositoryTools: true },
      repositorySession: { repositoryBitbucketContext: bitbucketContext },
    });

    expect(resolution.bitbucketContext ?? null).toBeNull();
    expect(resolution.updatedSession?.repositoryBitbucketContext).toBeUndefined();
  });

  it("reuses a Bitbucket clone made under the same connection", async () => {
    const repositorySession = {
      repositoryBitbucketContext: bitbucketContext,
      repositorySandboxSession: {
        sandboxId: "sandbox_existing",
        repositoryContextKey: JSON.stringify({
          provider: "bitbucket",
          repositoryUuid: "{repo-uuid}",
          repositoryFullName: "acme/web",
          pullRequestId: null,
          branch: "main",
        }),
        credentialOwnerWorkosUserId: "bitbucket-connection:user_admin",
        createdAt: "2026-11-28T00:00:00.000Z",
        lastUsedAt: "2026-11-28T00:00:00.000Z",
      },
    };

    const result = await getOrCreateConversationBitbucketRepositorySandbox({
      conversationId: "conv_123",
      surface: "web",
      bitbucketContext,
      repositorySession,
      organizationId: "org_123",
    });

    expect(result.sandboxId).toBe("sandbox_existing");
    expect(result.sandboxCreated).toBe(false);
    expect(createBitbucketRepositorySandboxMock).not.toHaveBeenCalled();
  });

  it("clones again once a different admin has connected Bitbucket", async () => {
    resolveBitbucketCredentialOwnerMock.mockResolvedValue("bitbucket-connection:user_other");
    createBitbucketRepositorySandboxMock.mockResolvedValue("sandbox_new");

    const result = await getOrCreateConversationBitbucketRepositorySandbox({
      conversationId: "conv_123",
      surface: "web",
      bitbucketContext,
      repositorySession: {
        repositorySandboxSession: {
          sandboxId: "sandbox_existing",
          repositoryContextKey: JSON.stringify({
            provider: "bitbucket",
            repositoryUuid: "{repo-uuid}",
            repositoryFullName: "acme/web",
            pullRequestId: null,
            branch: "main",
          }),
          credentialOwnerWorkosUserId: "bitbucket-connection:user_admin",
          createdAt: "2026-11-28T00:00:00.000Z",
          lastUsedAt: "2026-11-28T00:00:00.000Z",
        },
      },
      organizationId: "org_123",
    });

    expect(result.sandboxId).toBe("sandbox_new");
    expect(result.staleSandboxId).toBe("sandbox_existing");
  });

  it("refuses to clone when Bitbucket isn't connected", async () => {
    resolveBitbucketCredentialOwnerMock.mockResolvedValue(null);

    await expect(
      getOrCreateConversationBitbucketRepositorySandbox({
        conversationId: "conv_123",
        surface: "web",
        bitbucketContext,
        repositorySession: null,
        organizationId: "org_123",
      }),
    ).rejects.toThrow("bitbucket_not_connected");
    expect(createBitbucketRepositorySandboxMock).not.toHaveBeenCalled();
  });
});

describe("a remembered GitLab project that can't be used any more", () => {
  const oldServerContext = {
    resolved: true as const,
    provider: "gitlab" as const,
    projectId: 11,
    repositoryFullName: "acme/web",
    httpUrlToRepo: "https://git.old.example/acme/web.git",
  };
  const resolveFollowUp = () =>
    resolveConversationRepositoryContext({
      surface: "web",
      organizationId: "org_123",
      projectId: null,
      conversationText: "and where is the footer copy?",
      currentMessageText: "and where is the footer copy?",
      classification: {
        ...baseClassification,
        needsRepositoryTools: true,
        continuesRepositoryThread: true,
      },
      repositorySession: { repositoryGitLabContext: oldServerContext },
    });

  beforeEach(() => {
    vi.clearAllMocks();
    resolveConversationRepositoryGitHubContextMock.mockResolvedValue({ status: "not_applicable" });
    resolveConversationRepositoryGitLabContextMock.mockResolvedValue({ status: "not_applicable" });
  });

  afterEach(() => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(null));
  });

  it("isn't reused after the server changes, and the agent is told to ask for a new link", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      ok({ baseUrl: "https://git.new.example", accessToken: "glpat-new" }),
    );

    const result = await resolveFollowUp();

    expect(result.gitlabContext).toBeNull();
    expect(result.instructions).toContain("current GitLab server");
    expect(result.updatedSession?.repositoryGitLabContext).toBeUndefined();
  });

  it("isn't reused when the saved token can't be read, and the agent says who can fix it", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      err({ code: "gitlab_connection_decrypt_failed", message: "Unable to read" }),
    );

    const result = await resolveFollowUp();

    expect(result.gitlabContext).toBeNull();
    expect(result.instructions).toContain("under Integrations");
    expect(result.updatedSession?.repositoryGitLabContext).toBeUndefined();
  });

  it("is still reused while the server is unchanged", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      ok({ baseUrl: "https://git.old.example", accessToken: "glpat-old" }),
    );

    const result = await resolveFollowUp();

    expect(result.gitlabContext).toEqual(oldServerContext);
    expect(result.updatedSession?.repositoryGitLabContext).toEqual(oldServerContext);
  });
});
