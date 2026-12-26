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
import "dotenv/config";

import { randomInt } from "node:crypto";

import type { UIMessage } from "ai";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { db, schema } from "@/lib/database/client";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { getWebConversationRepositorySession } from "@/lib/agent-runtime/loops/conversation-repository-session";
import { err, ok } from "@/lib/primitives/result/results";
import { AI_FEATURES_REQUIRED_CODE, AI_FEATURES_REQUIRED_MESSAGE } from "@/lib/billing/ai-features";
import { ensureTeamMembership } from "@/lib/teams/default-workspace-team";
import { createMemoryFileStorageAdapter } from "../file/file.fixture";
import { createProjectTestFixture } from "../project/project.fixture";

const { resolveApiAuthContextFromSessionMock, ensureAiFeaturesAllowedMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  ensureAiFeaturesAllowedMock: vi.fn(),
}));
const { createInteractionMock } = vi.hoisted(() => ({
  createInteractionMock: vi.fn(),
}));
const {
  resolveHyperlocaliseAgentLanguageModelMock,
  createWebChatAgentUIStreamResponseMock,
  resolveGitLabProjectContextMock,
  resolveBitbucketRepositoryContextMock,
} = vi.hoisted(() => ({
  resolveHyperlocaliseAgentLanguageModelMock: vi.fn(),
  createWebChatAgentUIStreamResponseMock: vi.fn(() => new Response("stream-ok", { status: 200 })),
  resolveGitLabProjectContextMock: vi.fn(),
  resolveBitbucketRepositoryContextMock: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/conversations/interactions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/conversations/interactions")>();
  createInteractionMock.mockImplementation(actual.createInteraction);
  return {
    ...actual,
    createInteraction: createInteractionMock,
  };
});

vi.mock("@/lib/billing/ai-features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/ai-features")>();
  return {
    ...actual,
    ensureAiFeaturesAllowed: ensureAiFeaturesAllowedMock,
  };
});

vi.mock("@/lib/providers/organization-language-model", () => ({
  resolveHyperlocaliseAgentLanguageModel: resolveHyperlocaliseAgentLanguageModelMock,
}));

vi.mock("@/agents/hyperlocalise/agent/channels/web", () => ({
  createWebChatAgentUIStreamResponse: createWebChatAgentUIStreamResponseMock,
}));

vi.mock("@/lib/gitlab/repository-context", () => ({
  resolveGitLabProjectContext: resolveGitLabProjectContextMock,
}));

vi.mock("@/lib/bitbucket/repository-context", () => ({
  resolveBitbucketRepositoryContext: resolveBitbucketRepositoryContextMock,
}));

const app = createApp({ fileStorageAdapter: createMemoryFileStorageAdapter() });
const {
  authHeadersFor,
  cleanup,
  createProjectViaApi,
  createWorkosIdentity,
  createWorkosIdentityForOrganization,
  getLocalUserId,
} = createProjectTestFixture();

async function createGithubRepositoryFixture(input: {
  organizationId: string;
  enabled?: boolean;
  fullName?: string;
}) {
  const suffix = randomInt(100_000, 999_999);
  const githubInstallationId = `98${suffix}`;
  const githubRepositoryId = `10${suffix}`;
  const fullName = input.fullName ?? "hyperlocalise/hyperlocalise-web";
  const [owner, name] = fullName.split("/");

  await db.insert(schema.githubInstallations).values({
    organizationId: input.organizationId,
    githubInstallationId,
    githubAppId: "123",
    accountLogin: owner ?? "hyperlocalise",
    accountType: "Organization",
  });

  await db.insert(schema.githubInstallationRepositories).values({
    organizationId: input.organizationId,
    githubInstallationId,
    githubRepositoryId,
    owner: owner ?? "hyperlocalise",
    name: name ?? "hyperlocalise-web",
    fullName,
    private: true,
    archived: false,
    defaultBranch: "main",
    enabled: input.enabled ?? true,
  });

  return { githubInstallationId, githubRepositoryId, fullName };
}

beforeAll(async () => {
  await db.$client.query("select 1");
  ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
});

afterEach(async () => {
  vi.clearAllMocks();
  ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
  createWebChatAgentUIStreamResponseMock.mockReturnValue(
    new Response("stream-ok", { status: 200 }),
  );
  resolveGitLabProjectContextMock.mockResolvedValue(null);
  resolveBitbucketRepositoryContextMock.mockResolvedValue(null);
  await cleanup();
});

beforeEach(() => {
  resolveHyperlocaliseAgentLanguageModelMock.mockResolvedValue({
    model: "openai/gpt-6-luna",
    source: "gateway",
    modelId: "openai/gpt-6-luna",
  });
  createWebChatAgentUIStreamResponseMock.mockReturnValue(new Response(null, { status: 200 }));
});

describe("conversation creation", () => {
  it("accepts a proxied multipart request without content length", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate this to fr-FR");
    const request = new Request(
      `http://localhost/api/orgs/${identity.organization.slug}/conversations`,
      {
        method: "POST",
        headers,
        body: formData,
      },
    );
    const proxiedRequest = new Proxy(request, {
      get(target, property) {
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    const response = await app.fetch(proxiedRequest);

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      message: {
        text: "Translate this to fr-FR",
        senderType: "user",
      },
    });
  });

  it("creates a chat UI conversation with the initial user message", async () => {
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const identity = createWorkosIdentity();
    const projectResponse = await createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate this to fr-FR");
    formData.set("projectId", projectBody.project.id);

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      conversation: { id: string; source: string; projectId: string };
      message: { id: string; text: string; senderType: string };
    };
    expect(body.conversation).toMatchObject({
      source: "chat_ui",
      projectId: projectBody.project.id,
    });
    expect(body.message).toMatchObject({
      text: "Translate this to fr-FR",
      senderType: "user",
    });
    expect(trackSpy).toHaveBeenCalledWith(PRODUCT_USAGE_ANALYTICS_EVENTS.conversationCreated, {
      status: "created",
      source: "web",
    });
    expect(trackSpy).toHaveBeenCalledWith(PRODUCT_USAGE_ANALYTICS_EVENTS.conversationMessageSent, {
      status: "sent",
      source: "web",
    });
    trackSpy.mockRestore();
  });

  it("rejects chat streams when AI features are not allowed", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate this to fr-FR");

    const createdResponse = await app.request(
      `/api/orgs/${identity.organization.slug}/conversations`,
      {
        method: "POST",
        headers,
        body: formData,
      },
    );
    expect(createdResponse.status).toBe(201);
    const createdBody = (await createdResponse.json()) as {
      conversation: { id: string };
      message: { id: string };
    };

    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      }),
    );

    const response = await app.request(
      `/api/orgs/${identity.organization.slug}/conversations/${createdBody.conversation.id}/chat`,
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: [
            {
              id: createdBody.message.id,
              role: "user",
              parts: [{ type: "text", text: "Translate this to fr-FR" }],
            },
          ],
        }),
      },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: AI_FEATURES_REQUIRED_CODE,
      message: AI_FEATURES_REQUIRED_MESSAGE,
    });
    expect(createWebChatAgentUIStreamResponseMock).not.toHaveBeenCalled();
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalled();
  });

  it("stores initial translation source files on the conversation message", async () => {
    const identity = createWorkosIdentity();
    identity.organization.slug = "example org+東京";
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate the attached file");
    formData.append(
      "files",
      new File([JSON.stringify({ hello: "Hello" })], "source.json", {
        type: "application/json",
      }),
    );

    const response = await app.request(
      `/api/orgs/${encodeURIComponent(identity.organization.slug)}/conversations`,
      {
        method: "POST",
        headers,
        body: formData,
      },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      conversation: { id: string };
      files: Array<{ id: string; filename: string; sourceInteractionId: string }>;
    };
    expect(body.files).toHaveLength(1);
    expect(body.files[0]).toMatchObject({
      filename: "source.json",
      sourceInteractionId: body.conversation.id,
    });

    const [message] = await db
      .select()
      .from(schema.interactionMessages)
      .where(eq(schema.interactionMessages.interactionId, body.conversation.id))
      .limit(1);

    expect(message?.attachments).toEqual([
      expect.objectContaining({
        id: body.files[0]!.id,
        filename: "source.json",
        contentType: "application/json",
        url: `/api/orgs/${encodeURIComponent(identity.organization.slug)}/files/${body.files[0]!.id}`,
      }),
    ]);
    expect(message?.text).toContain(`sourceFileId=${body.files[0]!.id}`);
    expect(message?.text).toContain("fileFormat=json");
  });

  it("appends image sourceFileId markers so chat can create localization jobs", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Localize the attached image to ja-JP");
    formData.append(
      "files",
      new File([Uint8Array.from([137, 80, 78, 71])], "banner.png", {
        type: "image/png",
      }),
    );

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      conversation: { id: string };
      files: Array<{ id: string; filename: string }>;
      message: { text: string };
    };
    expect(body.files[0]).toMatchObject({ filename: "banner.png" });
    expect(body.message.text).toContain("Localize the attached image to ja-JP");
    expect(body.message.text).toContain(`sourceFileId=${body.files[0]!.id}`);
    expect(body.message.text).toContain("fileFormat=png");
  });

  it("seeds selected GitHub repository context when creating a chat UI conversation", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const organizationId = globalThis.__testApiAuthContext?.activeOrganization.localOrganizationId;
    if (!organizationId) {
      throw new Error("Expected test auth context to include an active organization");
    }
    const repository = await createGithubRepositoryFixture({ organizationId });
    const formData = new FormData();
    formData.set("text", "Review the repository localization setup");
    formData.set("repositoryFullName", repository.fullName);

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      conversation: { id: string };
    };
    const session = await getWebConversationRepositorySession(body.conversation.id);
    expect(session?.session.repositoryGitHubContext).toMatchObject({
      resolved: true,
      installationId: Number(repository.githubInstallationId),
      repositoryFullName: repository.fullName,
      branch: "main",
    });
  });

  it("seeds selected GitLab project context when creating a chat UI conversation", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    resolveGitLabProjectContextMock.mockResolvedValue({
      resolved: true,
      provider: "gitlab",
      projectId: 11,
      repositoryFullName: "acme/platform/web",
      httpUrlToRepo: "https://gitlab.com/acme/platform/web.git",
      branch: "main",
    });
    const formData = new FormData();
    formData.set("text", "Review the GitLab localization setup");
    formData.set("repositoryFullName", "acme/platform/web");
    formData.set("repositoryProvider", "gitlab");

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      conversation: { id: string };
    };
    const session = await getWebConversationRepositorySession(body.conversation.id);
    expect(session?.session.repositoryGitLabContext).toMatchObject({
      resolved: true,
      provider: "gitlab",
      projectId: 11,
      repositoryFullName: "acme/platform/web",
      branch: "main",
    });
  });

  it("seeds selected Bitbucket repository context when creating a chat UI conversation", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    resolveBitbucketRepositoryContextMock.mockResolvedValue({
      resolved: true,
      provider: "bitbucket",
      repositoryUuid: "{repo-uuid}",
      repositoryFullName: "acme/web",
      branch: "main",
    });
    const formData = new FormData();
    formData.set("text", "Where is the checkout copy?");
    formData.set("repositoryFullName", "acme/web");
    formData.set("repositoryProvider", "bitbucket");

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as { conversation: { id: string } };
    expect(resolveBitbucketRepositoryContextMock).toHaveBeenCalledWith({
      localOrganizationId: globalThis.__testApiAuthContext?.activeOrganization.localOrganizationId,
      repositoryFullName: "acme/web",
    });
    expect(resolveGitLabProjectContextMock).not.toHaveBeenCalled();
    const session = await getWebConversationRepositorySession(body.conversation.id);
    expect(session?.session.repositoryBitbucketContext).toMatchObject({
      provider: "bitbucket",
      repositoryFullName: "acme/web",
      branch: "main",
    });
    expect(session?.session.repositoryGitLabContext).toBeUndefined();
  });

  it("rejects a selected Bitbucket repository the workspace's connection can't open", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Where is the checkout copy?");
    formData.set("repositoryFullName", "acme/secret");
    formData.set("repositoryProvider", "bitbucket");

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "bitbucket_repository_not_available",
    });
  });

  it("rejects a selected GitHub repository that is not enabled", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const organizationId = globalThis.__testApiAuthContext?.activeOrganization.localOrganizationId;
    if (!organizationId) {
      throw new Error("Expected test auth context to include an active organization");
    }
    const repository = await createGithubRepositoryFixture({
      organizationId,
      enabled: false,
      fullName: "hyperlocalise/disabled-repo",
    });
    const formData = new FormData();
    formData.set("text", "Review the repository localization setup");
    formData.set("repositoryFullName", repository.fullName);

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "github_repository_not_available",
    });
  });

  it("stores reply attachment URLs with an encoded organization slug", async () => {
    const identity = createWorkosIdentity();
    identity.organization.slug = "example org+東京";
    const headers = await authHeadersFor(identity);
    const encodedOrganizationSlug = encodeURIComponent(identity.organization.slug);
    const conversationFormData = new FormData();
    conversationFormData.set("text", "Translate this first");

    const conversationResponse = await app.request(
      `/api/orgs/${encodedOrganizationSlug}/conversations`,
      {
        method: "POST",
        headers,
        body: conversationFormData,
      },
    );
    expect(conversationResponse.status).toBe(201);
    const conversationBody = (await conversationResponse.json()) as {
      conversation: { id: string };
    };
    const replyFormData = new FormData();
    replyFormData.set("text", "Here is another source file");
    replyFormData.append(
      "files",
      new File([JSON.stringify({ goodbye: "Goodbye" })], "reply.json", {
        type: "application/json",
      }),
    );

    const replyResponse = await app.request(
      `/api/orgs/${encodedOrganizationSlug}/conversations/${conversationBody.conversation.id}/messages`,
      {
        method: "POST",
        headers,
        body: replyFormData,
      },
    );

    expect(replyResponse.status).toBe(201);
    const replyBody = (await replyResponse.json()) as {
      message: { attachments: Array<{ id: string; url: string }> };
    };
    expect(replyBody.message.attachments).toEqual([
      expect.objectContaining({
        url: `/api/orgs/${encodedOrganizationSlug}/files/${replyBody.message.attachments[0]!.id}`,
      }),
    ]);
  });

  it("seeds selected GitHub repository context when replying to a chat UI conversation", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const organizationId = globalThis.__testApiAuthContext?.activeOrganization.localOrganizationId;
    if (!organizationId) {
      throw new Error("Expected test auth context to include an active organization");
    }
    const repository = await createGithubRepositoryFixture({ organizationId });
    const conversationFormData = new FormData();
    conversationFormData.set("text", "Start a repository task");
    const conversationResponse = await app.request(
      `/api/orgs/${identity.organization.slug}/conversations`,
      {
        method: "POST",
        headers,
        body: conversationFormData,
      },
    );
    expect(conversationResponse.status).toBe(201);
    const conversationBody = (await conversationResponse.json()) as {
      conversation: { id: string };
    };
    const replyFormData = new FormData();
    replyFormData.set("text", "Use the selected repository for this task");
    replyFormData.set("repositoryFullName", repository.fullName);

    const replyResponse = await app.request(
      `/api/orgs/${identity.organization.slug}/conversations/${conversationBody.conversation.id}/messages`,
      {
        method: "POST",
        headers,
        body: replyFormData,
      },
    );

    expect(replyResponse.status).toBe(201);
    const session = await getWebConversationRepositorySession(conversationBody.conversation.id);
    expect(session?.session.repositoryGitHubContext).toMatchObject({
      resolved: true,
      installationId: Number(repository.githubInstallationId),
      repositoryFullName: repository.fullName,
      branch: "main",
    });
  });

  it("does not leave an inbox conversation when initial file upload fails", async () => {
    const failingAdapter: FileStorageAdapter = {
      provider: "vercel_blob",
      put: vi.fn(async () => {
        throw new Error("storage unavailable");
      }),
      get: vi.fn(async () => null),
      delete: vi.fn(async () => {}),
      getSignedUrl: vi.fn(async () => "https://blob.example/signed"),
    };
    const failingApp = createApp({ fileStorageAdapter: failingAdapter });
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate the attached file");
    formData.append(
      "files",
      new File([JSON.stringify({ hello: "Hello" })], "source.json", {
        type: "application/json",
      }),
    );

    const response = await failingApp.request(
      `/api/orgs/${identity.organization.slug}/conversations`,
      {
        method: "POST",
        headers,
        body: formData,
      },
    );

    expect(response.status).toBe(500);

    const organizationId = globalThis.__testApiAuthContext?.activeOrganization.localOrganizationId;
    if (!organizationId) {
      throw new Error("Expected test auth context to include an active organization");
    }
    const conversations = await db
      .select()
      .from(schema.interactions)
      .where(eq(schema.interactions.organizationId, organizationId));
    const inboxItems = await db
      .select()
      .from(schema.inboxItems)
      .where(eq(schema.inboxItems.organizationId, organizationId));
    const storedFiles = await db
      .select()
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.organizationId, organizationId));

    expect(conversations).toHaveLength(0);
    expect(inboxItems).toHaveLength(0);
    expect(storedFiles).toHaveLength(0);
  });

  it("cleans up initial uploads when conversation creation fails", async () => {
    const adapter = createMemoryFileStorageAdapter();
    const deleteFile = vi.spyOn(adapter, "delete");
    const failingApp = createApp({ fileStorageAdapter: adapter });
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate the attached file");
    formData.append(
      "files",
      new File([JSON.stringify({ hello: "Hello" })], "source.json", {
        type: "application/json",
      }),
    );

    createInteractionMock.mockRejectedValueOnce(new Error("database unavailable"));

    const response = await failingApp.request(
      `/api/orgs/${identity.organization.slug}/conversations`,
      {
        method: "POST",
        headers,
        body: formData,
      },
    );

    expect(response.status).toBe(500);

    const organizationId = globalThis.__testApiAuthContext?.activeOrganization.localOrganizationId;
    if (!organizationId) {
      throw new Error("Expected test auth context to include an active organization");
    }
    const storedFiles = await db
      .select()
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.organizationId, organizationId));

    expect(storedFiles).toHaveLength(0);
    expect(deleteFile).toHaveBeenCalledOnce();
    const deletedFile = deleteFile.mock.calls[0]?.[0];
    expect(deletedFile?.keyOrUrl).toBeTruthy();
    await expect(adapter.get({ keyOrUrl: deletedFile?.keyOrUrl ?? "" })).resolves.toBeNull();
  });

  it("rejects conversations linked to another organization's project", async () => {
    const identity = createWorkosIdentity();
    const otherIdentity = createWorkosIdentity();
    const otherProjectResponse = await createProjectViaApi(otherIdentity);
    const otherProjectBody = (await otherProjectResponse.json()) as { project: { id: string } };
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate this");
    formData.set("projectId", otherProjectBody.project.id);

    const response = await app.request(`/api/orgs/${identity.organization.slug}/conversations`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "project_not_found" });
  });
});

describe("chat turn runs", () => {
  /**
   * Makes this person the chat's owner: chats are private to the sender of the first user
   * message. Tests start the turn as an admin, then hand the chat to a person without that power.
   */
  async function setChatOwner(conversationId: string, email: string) {
    await db
      .update(schema.interactionMessages)
      .set({ senderEmail: email })
      .where(
        and(
          eq(schema.interactionMessages.interactionId, conversationId),
          eq(schema.interactionMessages.senderType, "user"),
        ),
      );
  }

  async function createChatConversation(options?: {
    identity?: ReturnType<typeof createWorkosIdentity>;
    projectId?: string;
  }) {
    const identity = options?.identity ?? createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("text", "Translate this to fr-FR");
    if (options?.projectId) {
      formData.set("projectId", options.projectId);
    }
    const createdResponse = await app.request(
      `/api/orgs/${identity.organization.slug}/conversations`,
      { method: "POST", headers, body: formData },
    );
    expect(createdResponse.status).toBe(201);
    const body = (await createdResponse.json()) as {
      conversation: { id: string };
      message: { id: string };
    };
    const chatUrl = `/api/orgs/${identity.organization.slug}/conversations/${body.conversation.id}/chat`;
    const startTurn = () =>
      app.request(chatUrl, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            {
              id: body.message.id,
              role: "user",
              parts: [{ type: "text", text: "Translate this to fr-FR" }],
            },
          ],
        }),
      });
    return {
      identity,
      headers,
      chatUrl,
      startTurn,
      conversationId: body.conversation.id,
      ...body,
    };
  }

  it("starts one turn per user message and lets later requests join it", async () => {
    const { headers, chatUrl, startTurn, message } = await createChatConversation();

    const first = await startTurn();
    expect(first.status).toBe(200);
    expect(createWebChatAgentUIStreamResponseMock).toHaveBeenCalledTimes(1);
    const runId = (
      createWebChatAgentUIStreamResponseMock.mock.calls[0] as unknown as [{ runId: string }]
    )[0].runId;
    expect(runId).toEqual(expect.any(String));

    const second = await startTurn();
    expect(second.status).toBe(409);
    await expect(second.json()).resolves.toMatchObject({
      error: "run_in_progress",
      details: { runId },
    });
    expect(createWebChatAgentUIStreamResponseMock).toHaveBeenCalledTimes(1);

    const runResponse = await app.request(`${chatUrl}/run`, { headers });
    expect(runResponse.status).toBe(200);
    await expect(runResponse.json()).resolves.toMatchObject({
      run: { id: runId, userMessageId: message.id, status: "running", cancelRequested: false },
    });
  });

  it("records a cancel request on the running turn", async () => {
    const { headers, chatUrl, startTurn } = await createChatConversation();

    const noRun = await app.request(`${chatUrl}/run/cancel`, { method: "POST", headers });
    expect(noRun.status).toBe(404);

    expect((await startTurn()).status).toBe(200);
    const cancel = await app.request(`${chatUrl}/run/cancel`, { method: "POST", headers });
    expect(cancel.status).toBe(202);

    const runResponse = await app.request(`${chatUrl}/run`, { headers });
    await expect(runResponse.json()).resolves.toMatchObject({
      run: { status: "running", cancelRequested: true },
    });
  });

  it("refuses to start a turn again once it was answered", async () => {
    const { startTurn, conversationId } = await createChatConversation();
    expect((await startTurn()).status).toBe(200);
    await db
      .update(schema.conversationRuns)
      .set({ status: "interrupted" })
      .where(eq(schema.conversationRuns.interactionId, conversationId));

    const again = await startTurn();
    expect(again.status).toBe(409);
    await expect(again.json()).resolves.toMatchObject({ error: "turn_already_processed" });
  });

  it("starts the turn again when the process running it stopped reporting", async () => {
    const { startTurn, conversationId } = await createChatConversation();
    expect((await startTurn()).status).toBe(200);
    await db
      .update(schema.conversationRuns)
      .set({ heartbeatAt: new Date(Date.now() - 5 * 60_000) })
      .where(eq(schema.conversationRuns.interactionId, conversationId));

    const retry = await startTurn();
    expect(retry.status).toBe(200);
    expect(createWebChatAgentUIStreamResponseMock).toHaveBeenCalledTimes(2);
  });

  it("reports a stale running turn as failed until a client claims it again", async () => {
    const { headers, chatUrl, startTurn, conversationId } = await createChatConversation();
    expect((await startTurn()).status).toBe(200);
    await db
      .update(schema.conversationRuns)
      .set({ heartbeatAt: new Date(Date.now() - 5 * 60_000) })
      .where(eq(schema.conversationRuns.interactionId, conversationId));

    const stale = await app.request(`${chatUrl}/run`, { headers });
    expect(stale.status).toBe(200);
    await expect(stale.json()).resolves.toMatchObject({
      run: { status: "failed", cancelRequested: false },
    });
  });

  it("starts the turn again after the previous attempt failed", async () => {
    const { startTurn, conversationId } = await createChatConversation();
    expect((await startTurn()).status).toBe(200);
    await db
      .update(schema.conversationRuns)
      .set({ status: "failed" })
      .where(eq(schema.conversationRuns.interactionId, conversationId));

    const retry = await startTurn();
    expect(retry.status).toBe(200);
    expect(createWebChatAgentUIStreamResponseMock).toHaveBeenCalledTimes(2);
  });

  it("returns 202 when cancel is requested twice on the same running turn", async () => {
    const { headers, chatUrl, startTurn } = await createChatConversation();
    expect((await startTurn()).status).toBe(200);

    const first = await app.request(`${chatUrl}/run/cancel`, { method: "POST", headers });
    expect(first.status).toBe(202);
    const second = await app.request(`${chatUrl}/run/cancel`, { method: "POST", headers });
    expect(second.status).toBe(202);
    await expect(second.json()).resolves.toMatchObject({
      run: { status: "running", cancelRequested: true },
    });
  });

  it("refuses a turn on a conversation that is not a chat thread", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const [interaction] = await db
      .insert(schema.interactions)
      .values({
        organizationId,
        source: "workflow_approval",
        title: "Approve copy",
      })
      .returning({ id: schema.interactions.id });
    await db.insert(schema.inboxItems).values({
      interactionId: interaction!.id,
      organizationId,
      status: "active",
    });
    const [message] = await db
      .insert(schema.interactionMessages)
      .values({
        interactionId: interaction!.id,
        senderType: "user",
        text: "Please review",
      })
      .returning({ id: schema.interactionMessages.id });

    const response = await app.request(
      `/api/orgs/${identity.organization.slug}/conversations/${interaction!.id}/chat`,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            {
              id: message!.id,
              role: "user",
              parts: [{ type: "text", text: "Please review" }],
            },
          ],
        }),
      },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "conversation_not_replyable" });
    expect(createWebChatAgentUIStreamResponseMock).not.toHaveBeenCalled();
  });

  it("rejects a turn that is not the latest user message", async () => {
    const { headers, chatUrl, startTurn, conversationId } = await createChatConversation();
    await db.insert(schema.interactionMessages).values({
      interactionId: conversationId,
      senderType: "user",
      text: "Newer question",
      createdAt: new Date(Date.now() + 1_000),
    });

    const response = await startTurn();
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: "stale_user_message" });
    expect(createWebChatAgentUIStreamResponseMock).not.toHaveBeenCalled();

    const unknown = await app.request(chatUrl, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            role: "user",
            parts: [{ type: "text", text: "Translate this to fr-FR" }],
          },
        ],
      }),
    });
    expect(unknown.status).toBe(404);
    await expect(unknown.json()).resolves.toEqual({ error: "user_message_not_found" });
  });

  it("serves a stored full tool result for a message in the conversation", async () => {
    const { headers, chatUrl, conversationId } = await createChatConversation();
    const [agentMessage] = await db
      .insert(schema.interactionMessages)
      .values({ interactionId: conversationId, senderType: "agent", text: "Done" })
      .returning({ id: schema.interactionMessages.id });
    await db.insert(schema.interactionMessageToolOutputs).values({
      messageId: agentMessage!.id,
      toolCallId: "call_1",
      output: { content: "full" },
    });

    const found = await app.request(`${chatUrl}/messages/${agentMessage!.id}/tool-outputs/call_1`, {
      headers,
    });
    expect(found.status).toBe(200);
    await expect(found.json()).resolves.toEqual({ toolOutput: { output: { content: "full" } } });

    const missing = await app.request(
      `${chatUrl}/messages/${agentMessage!.id}/tool-outputs/call_2`,
      { headers },
    );
    expect(missing.status).toBe(404);
  });

  it("hides live run snapshots and tool outputs from members without ai_actions:run", async () => {
    const admin = createWorkosIdentity();
    const projectResponse = await createProjectViaApi(admin);
    expect(projectResponse.status).toBe(201);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; teamId: string };
    };

    const {
      headers: adminHeaders,
      chatUrl,
      startTurn,
      conversationId,
    } = await createChatConversation({
      identity: admin,
      projectId: projectBody.project.id,
    });
    expect((await startTurn()).status).toBe(200);

    const leakyParts = [
      { type: "reasoning", text: "secret plan" },
      { type: "text", text: "visible" },
    ] as UIMessage["parts"];
    await db
      .update(schema.conversationRuns)
      .set({ snapshotParts: leakyParts })
      .where(eq(schema.conversationRuns.interactionId, conversationId));

    const [agentMessage] = await db
      .insert(schema.interactionMessages)
      .values({ interactionId: conversationId, senderType: "agent", text: "Done" })
      .returning({ id: schema.interactionMessages.id });
    await db.insert(schema.interactionMessageToolOutputs).values({
      messageId: agentMessage!.id,
      toolCallId: "call_1",
      output: { content: "other-project listings", files: ["secret.txt"] },
    });

    const member = createWorkosIdentityForOrganization(admin.organization, "member");
    const translator = createWorkosIdentityForOrganization(admin.organization, "translator");
    const memberHeaders = await authHeadersFor(member);
    const translatorHeaders = await authHeadersFor(translator);
    const [memberUserId, translatorUserId] = await Promise.all([
      getLocalUserId(member.user.workosUserId),
      getLocalUserId(translator.user.workosUserId),
    ]);
    await Promise.all([
      ensureTeamMembership({ teamId: projectBody.project.teamId, userId: memberUserId }),
      ensureTeamMembership({ teamId: projectBody.project.teamId, userId: translatorUserId }),
    ]);

    const toolOutputUrl = `${chatUrl}/messages/${agentMessage!.id}/tool-outputs/call_1`;

    // A teammate on the project who did not start the chat does not learn it exists.
    for (const url of [`${chatUrl}/run`, toolOutputUrl]) {
      const response = await app.request(url, { headers: translatorHeaders });
      expect(response.status).toBe(404);
      const body = await response.json();
      expect(body).toEqual({ error: "not_found" });
      expect(JSON.stringify(body)).not.toContain("secret plan");
      expect(JSON.stringify(body)).not.toContain("other-project listings");
    }

    // A member who started the chat can open it, but not its run or tool outputs.
    await setChatOwner(conversationId, member.user.email);
    const memberRun = await app.request(`${chatUrl}/run`, { headers: memberHeaders });
    expect(memberRun.status).toBe(403);
    const memberRunBody = await memberRun.json();
    expect(memberRunBody).toEqual({ error: "forbidden" });
    expect(JSON.stringify(memberRunBody)).not.toContain("secret plan");

    const memberTool = await app.request(toolOutputUrl, { headers: memberHeaders });
    expect(memberTool.status).toBe(403);
    const memberToolBody = await memberTool.json();
    expect(memberToolBody).toEqual({ error: "forbidden" });
    expect(JSON.stringify(memberToolBody)).not.toContain("other-project listings");

    await setChatOwner(conversationId, translator.user.email);
    const translatorRun = await app.request(`${chatUrl}/run`, { headers: translatorHeaders });
    expect(translatorRun.status).toBe(200);
    await expect(translatorRun.json()).resolves.toMatchObject({
      run: { parts: leakyParts },
    });

    const translatorTool = await app.request(toolOutputUrl, { headers: translatorHeaders });
    expect(translatorTool.status).toBe(200);
    await expect(translatorTool.json()).resolves.toEqual({
      toolOutput: { output: { content: "other-project listings", files: ["secret.txt"] } },
    });

    const adminRun = await app.request(`${chatUrl}/run`, { headers: adminHeaders });
    expect(adminRun.status).toBe(200);
  });

  it("refuses members without ai_actions:run from starting or cancelling a chat turn", async () => {
    const admin = createWorkosIdentity();
    const projectResponse = await createProjectViaApi(admin);
    expect(projectResponse.status).toBe(201);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; teamId: string };
    };

    const { chatUrl, startTurn, conversationId } = await createChatConversation({
      identity: admin,
      projectId: projectBody.project.id,
    });
    expect((await startTurn()).status).toBe(200);
    createWebChatAgentUIStreamResponseMock.mockClear();

    const member = createWorkosIdentityForOrganization(admin.organization, "member");
    const memberHeaders = await authHeadersFor(member);
    await ensureTeamMembership({
      teamId: projectBody.project.teamId,
      userId: await getLocalUserId(member.user.workosUserId),
    });
    await setChatOwner(conversationId, member.user.email);

    const memberTurn = await app.request(chatUrl, {
      method: "POST",
      headers: { ...memberHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ id: "ignored", role: "user", parts: [{ type: "text", text: "Hi" }] }],
      }),
    });
    expect(memberTurn.status).toBe(403);
    await expect(memberTurn.json()).resolves.toEqual({ error: "forbidden" });
    expect(createWebChatAgentUIStreamResponseMock).not.toHaveBeenCalled();

    const memberCancel = await app.request(`${chatUrl}/run/cancel`, {
      method: "POST",
      headers: memberHeaders,
    });
    expect(memberCancel.status).toBe(403);
    await expect(memberCancel.json()).resolves.toEqual({ error: "forbidden" });
  });
});
