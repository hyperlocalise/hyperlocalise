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

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const { syncInstallationRepositoriesMock } = vi.hoisted(() => ({
  syncInstallationRepositoriesMock: vi.fn(async () => []),
}));
const { deleteInstallationMock } = vi.hoisted(() => ({
  deleteInstallationMock: vi.fn(async () => ({ status: 204 })),
}));

vi.mock("@/lib/agents/github/repositories", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/agents/github/repositories")>();
  return {
    ...original,
    syncInstallationRepositories: syncInstallationRepositoriesMock,
  };
});
vi.mock("@/lib/agents/github/app", () => ({
  getGitHubApp: () => ({
    octokit: {
      request: deleteInstallationMock,
    },
  }),
}));

const { resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { verifyGitHubState } from "@/lib/agents/github/oauth-state";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";

const client = testClient<AppType>(createApp());
const fixture = createProjectTestFixture();

async function createInstallationFixture(role: "admin" | "member" | "developer" = "admin") {
  const identity = fixture.createWorkosIdentityWithRole(role);
  const headers = await fixture.authHeadersFor(identity);
  const auth = globalThis.__testApiAuthContext;
  if (!auth) {
    throw new Error("missing auth context");
  }

  await db.insert(schema.githubInstallations).values({
    organizationId: auth.organization.localOrganizationId,
    githubInstallationId: "987654",
    githubAppId: "123",
    accountLogin: "hyperlocalise",
    accountType: "Organization",
  });

  await db.insert(schema.githubInstallationRepositories).values([
    {
      organizationId: auth.organization.localOrganizationId,
      githubInstallationId: "987654",
      githubRepositoryId: "101",
      owner: "hyperlocalise",
      name: "hyperlocalise",
      fullName: "hyperlocalise/hyperlocalise",
      private: false,
      archived: false,
      defaultBranch: "main",
      enabled: true,
    },
    {
      organizationId: auth.organization.localOrganizationId,
      githubInstallationId: "987654",
      githubRepositoryId: "102",
      owner: "hyperlocalise",
      name: "demo-repository",
      fullName: "hyperlocalise/demo-repository",
      private: true,
      archived: false,
      defaultBranch: "main",
      enabled: false,
    },
  ]);

  return { auth, headers, organizationSlug: identity.organization.slug ?? "missing-slug" };
}

describe("githubInstallationRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("returns installation metadata with repository counts", async () => {
    const { headers, organizationSlug } = await createInstallationFixture();

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].$get(
      { param: { organizationSlug } },
      { headers },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      installation: {
        accountLogin: "hyperlocalise",
        repositoryCount: 2,
        enabledRepositoryCount: 1,
      },
    });
  });

  it("lists and searches synced repositories", async () => {
    const { headers, organizationSlug } = await createInstallationFixture();

    const response = await client.api.orgs[":organizationSlug"]["github-installation"][
      "repositories"
    ].$get(
      {
        param: { organizationSlug },
        query: { q: "demo" },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      repositories: Array<{
        fullName: string;
        private: boolean;
        enabled: boolean;
      }>;
    };
    expect(body.repositories).toHaveLength(1);
    expect(body.repositories[0]).toMatchObject({
      fullName: "hyperlocalise/demo-repository",
      private: true,
      enabled: false,
    });
  });

  it("names only the linked projects the caller can open", async () => {
    const { auth, headers, organizationSlug } = await createInstallationFixture("developer");
    const organizationId = auth.organization.localOrganizationId;
    const projectId = `project_${randomUUID()}`;
    // No team: the project goes to a workspace team the developer is not in.
    await db.insert(schema.projects).values({
      id: projectId,
      identifier: uniqueTestProjectIdentifier(),
      organizationId,
      teamId: null,
      createdByUserId: auth.user.localUserId,
      name: "Hidden Project",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en",
      targetLocales: ["fr"],
    });
    await db.insert(schema.projectRepositories).values({
      organizationId,
      projectId,
      provider: "github",
      repositoryFullName: "hyperlocalise/hyperlocalise",
    });

    const response = await client.api.orgs[":organizationSlug"]["github-installation"][
      "repositories"
    ].$get({ param: { organizationSlug }, query: {} }, { headers });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      repositories: Array<{ fullName: string; linkedProjects: Array<{ id: string }> }>;
    };
    const repository = body.repositories.find(
      (item) => item.fullName === "hyperlocalise/hyperlocalise",
    );
    expect(repository?.linkedProjects).toEqual([]);
  });

  it("forbids members without integrations:read from listing repositories", async () => {
    const { headers, organizationSlug } = await createInstallationFixture("member");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"][
      "repositories"
    ].$get(
      {
        param: { organizationSlug },
        query: {},
      },
      { headers },
    );

    expect(response.status).toBe(403);
  });

  it("allows admins to update enabled repositories", async () => {
    const { auth, headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"][
      "repositories"
    ].$patch(
      {
        param: { organizationSlug },
        json: { enabledRepositoryIds: ["102"] },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const repositories = await db
      .select()
      .from(schema.githubInstallationRepositories)
      .where(
        eq(
          schema.githubInstallationRepositories.organizationId,
          auth.organization.localOrganizationId,
        ),
      );
    expect(
      repositories.find((repository) => repository.githubRepositoryId === "101")?.enabled,
    ).toBe(false);
    expect(
      repositories.find((repository) => repository.githubRepositoryId === "102")?.enabled,
    ).toBe(true);
  });

  it("blocks members from updating enabled repositories", async () => {
    const { headers, organizationSlug } = await createInstallationFixture("member");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"][
      "repositories"
    ].$patch(
      {
        param: { organizationSlug },
        json: { enabledRepositoryIds: ["102"] },
      },
      { headers },
    );

    expect(response.status).toBe(403);
  });

  it("creates an install URL with a persisted user-bound state", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext;
    if (!auth) {
      throw new Error("missing auth context");
    }
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await client.api.orgs[":organizationSlug"]["github-installation"][
      "install-url"
    ].$get({ param: { organizationSlug } }, { headers });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string };
    const url = new URL(body.url);
    const state = url.searchParams.get("state");
    expect(state).toBeTruthy();
    const verified = await verifyGitHubState(state ?? "", env.GITHUB_OAUTH_STATE_SECRET ?? "");
    expect(verified).toMatchObject({ slug: organizationSlug });

    const states = await db
      .select()
      .from(schema.githubInstallationStates)
      .where(
        eq(schema.githubInstallationStates.organizationId, auth.organization.localOrganizationId),
      );
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({
      nonce: verified?.nonce,
      userId: auth.user.localUserId,
      consumedAt: null,
    });
  });

  it("allows admins to trigger repository sync", async () => {
    syncInstallationRepositoriesMock.mockResolvedValueOnce([
      {
        id: 103,
        owner: "hyperlocalise",
        name: "synced",
        fullName: "hyperlocalise/synced",
        private: false,
        archived: false,
        defaultBranch: "main",
      },
    ] as never);
    const { headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"][
      "repositories"
    ].sync.$post({ param: { organizationSlug } }, { headers });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ syncedRepositoryCount: 1 });
    expect(syncInstallationRepositoriesMock).toHaveBeenCalledWith({
      organizationId: globalThis.__testApiAuthContext?.organization.localOrganizationId,
      githubInstallationId: "987654",
    });
  });

  it("revokes the GitHub App installation and removes local state", async () => {
    const { auth, headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].$delete(
      { param: { organizationSlug } },
      { headers },
    );

    expect(response.status).toBe(204);
    expect(deleteInstallationMock).toHaveBeenCalledWith(
      "DELETE /app/installations/{installation_id}",
      {
        installation_id: 987654,
      },
    );

    const [installation] = await db
      .select()
      .from(schema.githubInstallations)
      .where(eq(schema.githubInstallations.organizationId, auth.organization.localOrganizationId));
    expect(installation).toBeUndefined();
  });

  it("cleans up local state when GitHub installation is already removed", async () => {
    deleteInstallationMock.mockRejectedValueOnce({ status: 404 });
    const { auth, headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].$delete(
      { param: { organizationSlug } },
      { headers },
    );

    expect(response.status).toBe(204);

    const [installation] = await db
      .select()
      .from(schema.githubInstallations)
      .where(eq(schema.githubInstallations.organizationId, auth.organization.localOrganizationId));
    expect(installation).toBeUndefined();
  });

  it("cleans up local state when GitHub returns 410 Gone", async () => {
    deleteInstallationMock.mockRejectedValueOnce({ status: 410 });
    const { auth, headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].$delete(
      { param: { organizationSlug } },
      { headers },
    );

    expect(response.status).toBe(204);

    const [installation] = await db
      .select()
      .from(schema.githubInstallations)
      .where(eq(schema.githubInstallations.organizationId, auth.organization.localOrganizationId));
    expect(installation).toBeUndefined();
  });

  it("does not remove local state when remote revocation fails", async () => {
    deleteInstallationMock.mockRejectedValueOnce({ status: 500 });
    const { auth, headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].$delete(
      { param: { organizationSlug } },
      { headers },
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "github_installation_revoke_failed",
    });

    const [installation] = await db
      .select()
      .from(schema.githubInstallations)
      .where(eq(schema.githubInstallations.organizationId, auth.organization.localOrganizationId));
    expect(installation).toBeDefined();
  });

  it("returns default automation settings for a repository", async () => {
    const { headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].repositories[
      ":githubRepositoryId"
    ]["automation-settings"].$get(
      {
        param: { organizationSlug, githubRepositoryId: "101" },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      githubRepositoryAutomationSettings: {
        githubRepositoryId: "101",
        configVersion: 0,
        nextRunAt: null,
        settings: {
          workflows: {
            pushSource: { enabled: false },
            pullTranslations: { enabled: false },
            validation: { enabled: false },
          },
          trigger: null,
          statusCheck: { enabled: false, mode: "blocking" },
        },
      },
    });
  });

  it("saves automation settings per repository without affecting other repos", async () => {
    const { headers, organizationSlug } = await createInstallationFixture("admin");

    const saveResponse = await client.api.orgs[":organizationSlug"][
      "github-installation"
    ].repositories[":githubRepositoryId"]["automation-settings"].$put(
      {
        param: { organizationSlug, githubRepositoryId: "101" },
        json: {
          settings: {
            workflows: {
              pushSource: { enabled: true },
              pullTranslations: { enabled: false, commitMessage: "WEB-12 Texts" },
              validation: { enabled: false },
            },
            statusCheck: { enabled: true, mode: "blocking" },
            trigger: {
              mode: "push",
              branches: ["main", "release/*"],
            },
          },
        },
      },
      { headers },
    );

    expect(saveResponse.status).toBe(200);
    await expect(saveResponse.json()).resolves.toMatchObject({
      githubRepositoryAutomationSettings: {
        githubRepositoryId: "101",
        configVersion: 1,
        settings: {
          workflows: {
            pushSource: { enabled: true },
            pullTranslations: { enabled: false, commitMessage: "WEB-12 Texts" },
          },
          statusCheck: { enabled: true, mode: "blocking" },
          trigger: {
            mode: "push",
            branches: ["main", "release/*"],
          },
        },
      },
    });

    const otherRepoResponse = await client.api.orgs[":organizationSlug"][
      "github-installation"
    ].repositories[":githubRepositoryId"]["automation-settings"].$get(
      {
        param: { organizationSlug, githubRepositoryId: "102" },
      },
      { headers },
    );

    expect(otherRepoResponse.status).toBe(200);
    await expect(otherRepoResponse.json()).resolves.toMatchObject({
      githubRepositoryAutomationSettings: {
        githubRepositoryId: "102",
        configVersion: 0,
        settings: {
          trigger: null,
        },
      },
    });
  });

  it("rejects unusable automation settings without a trigger", async () => {
    const { headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].repositories[
      ":githubRepositoryId"
    ]["automation-settings"].$put(
      {
        param: { organizationSlug, githubRepositoryId: "101" },
        json: {
          settings: {
            workflows: {
              validation: { enabled: true },
            },
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "automation_trigger_required",
    });
  });

  it("stores scheduled automation with next run metadata", async () => {
    const { headers, organizationSlug } = await createInstallationFixture("admin");

    const response = await client.api.orgs[":organizationSlug"]["github-installation"].repositories[
      ":githubRepositoryId"
    ]["automation-settings"].$put(
      {
        param: { organizationSlug, githubRepositoryId: "101" },
        json: {
          settings: {
            workflows: {
              pullTranslations: { enabled: true },
            },
            trigger: {
              mode: "scheduled",
              cadence: "daily",
              hourUtc: 4,
              timezone: "UTC",
            },
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      githubRepositoryAutomationSettings: {
        settings: {
          trigger: {
            mode: "scheduled",
            cadence: "daily",
            hourUtc: 4,
            timezone: "UTC",
          },
        },
        nextRunAt: expect.any(String),
      },
    });
  });
});
