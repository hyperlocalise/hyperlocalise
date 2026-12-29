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

import { createHmac, randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  enqueueActivityLogEventMock,
  canReadGitLabRepositoryMock,
  getGitLabProjectMock,
  getGitLabTokenAbilitiesMock,
  listGitLabMembershipProjectsMock,
  loadGitLabConnectionCredentialsMock,
  loadBitbucketAccessMock,
  forwardGitLabRequestMock,
  getPipesAccountStatusMock,
  resolveApiAuthContextFromSessionMock,
} = vi.hoisted(() => ({
  enqueueActivityLogEventMock: vi.fn(async () => ({ ok: true as const, value: {} })),
  canReadGitLabRepositoryMock: vi.fn(),
  getGitLabProjectMock: vi.fn(),
  getGitLabTokenAbilitiesMock: vi.fn(),
  listGitLabMembershipProjectsMock: vi.fn(),
  loadGitLabConnectionCredentialsMock: vi.fn(),
  loadBitbucketAccessMock: vi.fn(),
  forwardGitLabRequestMock: vi.fn(),
  getPipesAccountStatusMock: vi.fn(),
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

vi.mock("@/lib/bitbucket/pipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bitbucket/pipes")>()),
  loadBitbucketAccess: loadBitbucketAccessMock,
}));

vi.mock("@/lib/pipes/accounts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pipes/accounts")>()),
  getPipesAccountStatus: getPipesAccountStatusMock,
}));

vi.mock("@/lib/gitlab/connections", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gitlab/connections")>()),
  loadGitLabConnectionCredentials: loadGitLabConnectionCredentialsMock,
}));

vi.mock("@/lib/gitlab/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gitlab/client")>()),
  canReadGitLabRepository: canReadGitLabRepositoryMock,
  getGitLabProject: getGitLabProjectMock,
  getGitLabTokenAbilities: getGitLabTokenAbilitiesMock,
  listGitLabMembershipProjects: listGitLabMembershipProjectsMock,
}));

vi.mock("@/lib/gitlab/gitlab-egress", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gitlab/gitlab-egress")>()),
  forwardGitLabRequestViaGoSvc: forwardGitLabRequestMock,
}));

vi.mock("@/lib/activity-log/activity-log-writer", () => ({
  enqueueActivityLogEvent: enqueueActivityLogEventMock,
  enqueueActivityLogEvents: vi.fn(async () => []),
}));

import type { WorkosAuthIdentity } from "@/api/auth/workos";
import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { listWorkspaceAutomations } from "@/lib/agents/workspace-automations";
import { contentSyncFingerprintFromConfig } from "@/lib/agents/content-sync/content-sync-config";
import { createContentfulConnection } from "@/lib/contentful/connections";
import { db, schema } from "@/lib/database/client";
import type { GitLabProject } from "@/lib/gitlab/types";
import { gitlabWebhookSecret, gitlabWebhookUrl } from "@/lib/gitlab/webhooks";
import { err, ok } from "@/lib/primitives/result/results";
import { bitbucketWebhookSecret } from "@/lib/bitbucket/webhooks";
import { saveProjectContentSync } from "@/lib/projects/content-sync/project-content-sync";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { parseVisualWorkflowV3Definition } from "@/lib/visual-workflows/schema/definition-migration";
import { createZendeskConnection } from "@/lib/zendesk/connections";
import { createEmptyVisualWorkflowDefinition } from "@/lib/visual-workflows/schema/serializers";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { createProjectTestFixture } from "./project.fixture";

const enqueue = vi.fn(async () => ({ ids: ["queued"] }));
const app = createApp({ projectContentSyncQueue: { enqueue } });
const client = testClient<AppType>(app);
const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  loadBitbucketAccessMock.mockReset();
  loadBitbucketAccessMock.mockResolvedValue(
    err({
      code: "bitbucket_not_connected",
      message: "Connect Bitbucket in Integrations before syncing.",
    }),
  );
  getPipesAccountStatusMock.mockResolvedValue(
    ok({ connected: false, needsReauthorization: false, apiKeyLast4: null }),
  );
  loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(null));
  getGitLabTokenAbilitiesMock.mockReset();
  getGitLabTokenAbilitiesMock.mockResolvedValue(ok(null));
  canReadGitLabRepositoryMock.mockReset();
  canReadGitLabRepositoryMock.mockResolvedValue(ok(true));
});

afterEach(async () => {
  vi.clearAllMocks();
  await projectFixture.cleanup();
});

async function seedWorkspace(options: { source?: "native" | "external_tms" } = {}) {
  const admin = projectFixture.createWorkosIdentityWithRole("admin");
  const { organization, user } = await projectFixture.createLocalWorkosIdentity(admin);
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const source = options.source ?? "native";
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Sync project",
      source,
      ...(source === "external_tms"
        ? { externalProviderKind: "phrase" as const, externalProjectId: "42" }
        : {}),
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();

  const suffix = BigInt(`0x${randomUUID().replaceAll("-", "").slice(0, 12)}`)
    .toString()
    .slice(0, 12);
  const githubInstallationId = `7${suffix}`;
  await db.insert(schema.githubInstallations).values({
    organizationId: organization.id,
    githubInstallationId,
    githubAppId: "123",
    accountLogin: "acme",
    accountType: "Organization",
  });
  const [repository] = await db
    .insert(schema.githubInstallationRepositories)
    .values({
      organizationId: organization.id,
      githubInstallationId,
      githubRepositoryId: `6${suffix}`,
      owner: "acme",
      name: "web",
      fullName: "acme/web",
      private: true,
      archived: false,
      defaultBranch: "main",
      enabled: true,
    })
    .returning();

  return { admin, organization, project: project!, repository: repository! };
}

async function seedGitHubSync(input: {
  organizationId: string;
  projectId: string;
  repositoryId: string;
}) {
  const saved = await saveProjectContentSync({
    organizationId: input.organizationId,
    projectId: input.projectId,
    syncConfig: { ...syncBody(input.repositoryId).syncConfig, resourceKey: "acme/web" },
    schedule: "manual",
    userId: null,
  });
  expect(saved.ok).toBe(true);
}

function routeFor() {
  return client.api.orgs[":organizationSlug"].projects[":projectId"]["content-sync"];
}

function paramFor(identity: WorkosAuthIdentity, projectId: string) {
  return { organizationSlug: identity.organization.slug ?? "missing-slug", projectId };
}

function syncBody(connectionId: string) {
  return {
    schedule: "hourly" as const,
    syncConfig: {
      provider: "github" as const,
      connectionId,
      // The server takes the repository name from the connection, not from the request.
      resourceKey: "someone/else",
      providerFolder: "locales/",
      projectFolder: "github/acme/web",
      branch: "release",
      pathTemplate: "{{locale}}.json",
    },
  };
}

describe("project content sync routes", () => {
  it("saves settings, starts a run and lists it", async () => {
    const { admin, project, repository } = await seedWorkspace();
    const headers = await projectFixture.authHeadersFor(admin);
    const param = paramFor(admin, project.id);

    const empty = await routeFor().$get({ query: {}, param }, { headers });
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({
      contentSync: { sync: null, runs: [], lastSyncedAt: null },
    });

    const connections = await routeFor().connections.$get({ param, query: {} }, { headers });
    expect(await connections.json()).toEqual({
      connections: [
        {
          provider: "github",
          connectionId: repository.id,
          resourceKey: "acme/web",
          branch: "main",
        },
      ],
      contentful: { connections: [], connectionId: null, contentTypes: null },
      gitlab: { connected: false, available: false, connectionId: null, tokenCanSend: null },
      gitlabConnections: [],
      bitbucket: { connected: false, needsReconnect: false, available: false },
      services: {
        zendesk: { status: "not_connected", connections: [] },
        notion: { status: "not_connected", connections: [] },
        google_drive: { status: "not_connected", connections: [] },
        intercom: { status: "not_connected", connections: [] },
        sanity: { status: "not_connected", connections: [] },
        webflow: { status: "not_connected", connections: [] },
        storyblok: { status: "not_connected", connections: [] },
        braze: { status: "not_connected", connections: [] },
        iterable: { status: "not_connected", connections: [] },
        customer_io: { status: "not_connected", connections: [] },
        loops: { status: "not_connected", connections: [] },
        hubspot: { status: "not_connected", connections: [] },
        mailchimp: { status: "not_connected", connections: [] },
      },
      account: null,
    });

    const saved = await routeFor().$put(
      { query: {}, param, json: syncBody(repository.id) },
      { headers },
    );
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as { sync: { syncConfig: Record<string, unknown> } };
    // A GitHub sync keeps its branch and language file paths, as GitLab and Bitbucket do.
    expect(savedBody.sync.syncConfig).toMatchObject({
      resourceKey: "acme/web",
      providerFolder: "locales",
      branch: "release",
      pathTemplate: "{{locale}}.json",
    });
    expect(enqueueActivityLogEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "project_settings_changed",
        payload: { changedFields: ["sync"], projectId: project.id },
      }),
    );

    const started = await routeFor().runs.$post({ query: {}, param }, { headers });
    expect(started.status).toBe(202);
    expect(enqueue).toHaveBeenCalledTimes(1);

    const again = await routeFor().runs.$post({ query: {}, param }, { headers });
    expect(again.status).toBe(409);

    const listed = await routeFor().$get({ query: {}, param }, { headers });
    const listedBody = (await listed.json()) as {
      contentSync: { runs: Array<{ status: string; trigger: string }> };
    };
    expect(listedBody.contentSync.runs).toEqual([
      expect.objectContaining({ status: "running", trigger: "manual" }),
    ]);

    const busy = await routeFor().$delete({ query: {}, param }, { headers });
    expect(busy.status).toBe(409);

    await db
      .update(schema.projectContentSyncRuns)
      .set({ status: "succeeded" })
      .where(eq(schema.projectContentSyncRuns.projectId, project.id));
    const removed = await routeFor().$delete({ query: {}, param }, { headers });
    expect(removed.status).toBe(204);
    const runs = await db
      .select()
      .from(schema.projectContentSyncRuns)
      .where(eq(schema.projectContentSyncRuns.projectId, project.id));
    expect(runs).toHaveLength(0);
  });

  it("keeps several syncs in one project, each on its own", async () => {
    const { admin, project, repository } = await seedWorkspace();
    const headers = await projectFixture.authHeadersFor(admin);
    const param = paramFor(admin, project.id);
    const body = syncBody(repository.id);
    const add = async (config: Partial<(typeof body)["syncConfig"]>) => {
      const response = await routeFor().$post(
        { param, json: { ...body, syncConfig: { ...body.syncConfig, ...config } } },
        { headers },
      );
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    };
    const syncIdOf = (added: Awaited<ReturnType<typeof add>>) => {
      expect(added.status, JSON.stringify(added.body)).toBe(201);
      return (added.body.sync as { id: string }).id;
    };

    const release = syncIdOf(await add({}));
    const main = syncIdOf(await add({ branch: "main", projectFolder: "web" }));
    expect(await add({ branch: "next", projectFolder: "web/next" })).toMatchObject({
      status: 409,
      body: { error: "content_sync_folder_taken" },
    });
    expect(await add({ projectFolder: "copy" })).toMatchObject({
      status: 409,
      body: { error: "content_sync_repository_taken" },
    });

    // Each request is about the sync it names, and about the first one when it names none.
    const started = await routeFor().runs.$post({ param, query: { syncId: main } }, { headers });
    expect(started.status).toBe(202);
    const read = async (syncId?: string) => {
      const response = await routeFor().$get({ param, query: { syncId } }, { headers });
      return (await response.json()) as {
        contentSync: { sync: { id: string } | null; runs: unknown[] };
      };
    };
    expect((await read(main)).contentSync).toMatchObject({ sync: { id: main }, runs: [{}] });
    expect((await read()).contentSync).toMatchObject({ sync: { id: release }, runs: [] });

    const changed = await routeFor().$put(
      {
        param,
        query: { syncId: main },
        json: { ...body, syncConfig: { ...body.syncConfig, branch: "", projectFolder: "site" } },
      },
      { headers },
    );
    expect(changed.status).toBe(200);
    const removed = await routeFor().$delete({ param, query: { syncId: release } }, { headers });
    expect(removed.status).toBe(204);
    expect((await read()).contentSync).toMatchObject({
      sync: { id: main, syncConfig: { projectFolder: "site" } },
    });
    const missing = await routeFor().$get({ param, query: { syncId: release } }, { headers });
    expect(missing.status).toBe(404);
  });

  it("refuses a GitHub repository that its Automation settings already sync", async () => {
    const { admin, organization, project, repository } = await seedWorkspace();
    const headers = await projectFixture.authHeadersFor(admin);
    const param = paramFor(admin, project.id);
    const settings = (trigger: { mode: "push"; branches: string[] } | null) => ({
      workflows: {
        pushSource: { enabled: true, projectId: project.id },
        pullTranslations: { enabled: false, projectId: null },
      },
      trigger,
    });
    await db.insert(schema.githubRepositoryAutomationSettings).values({
      organizationId: organization.id,
      githubInstallationRepositoryId: repository.id,
      settings: settings({ mode: "push", branches: ["main"] }),
    });
    const refused = await routeFor().$post({ param, json: syncBody(repository.id) }, { headers });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: "content_sync_github_automation_overlap" });

    await db
      .update(schema.githubRepositoryAutomationSettings)
      .set({ settings: settings(null) })
      .where(eq(schema.githubRepositoryAutomationSettings.organizationId, organization.id));
    const added = await routeFor().$post({ param, json: syncBody(repository.id) }, { headers });
    expect(added.status).toBe(201);
  });

  it("lets members read but not change the sync", async () => {
    const { admin, project, repository } = await seedWorkspace();
    await seedGitHubSync({
      organizationId: project.organizationId,
      projectId: project.id,
      repositoryId: repository.id,
    });

    const member = projectFixture.createWorkosIdentityForOrganization(admin.organization, "member");
    const memberHeaders = await projectFixture.authHeadersFor(member);
    const param = paramFor(member, project.id);
    await db.insert(schema.teamMemberships).values({
      teamId: project.teamId!,
      userId: await projectFixture.getLocalUserId(member.user.workosUserId),
      role: "member",
    });

    const read = await routeFor().$get({ query: {}, param }, { headers: memberHeaders });
    expect(read.status).toBe(200);

    const write = await routeFor().$put(
      { query: {}, param, json: syncBody(repository.id) },
      { headers: memberHeaders },
    );
    expect(write.status).toBe(403);
    const run = await routeFor().runs.$post({ query: {}, param }, { headers: memberHeaders });
    expect(run.status).toBe(403);
    const connections = await routeFor().connections.$get(
      { param, query: {} },
      { headers: memberHeaders },
    );
    expect(connections.status).toBe(403);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses another workspace's repository, a disabled one and other providers", async () => {
    const { admin, project, repository } = await seedWorkspace();
    const other = await seedWorkspace();
    await seedGitHubSync({
      organizationId: project.organizationId,
      projectId: project.id,
      repositoryId: repository.id,
    });
    const headers = await projectFixture.authHeadersFor(admin);
    const param = paramFor(admin, project.id);

    const foreign = await routeFor().$put(
      { query: {}, param, json: syncBody(other.repository.id) },
      { headers },
    );
    expect(foreign.status).toBe(400);
    expect(await foreign.json()).toMatchObject({ error: "content_sync_connection_required" });

    await db
      .update(schema.githubInstallationRepositories)
      .set({ enabled: false })
      .where(eq(schema.githubInstallationRepositories.id, repository.id));
    const disabled = await routeFor().$put(
      { query: {}, param, json: syncBody(repository.id) },
      { headers },
    );
    expect(disabled.status).toBe(400);

    const intercom = await routeFor().$put(
      {
        query: {},
        param,
        json: {
          ...syncBody(repository.id),
          syncConfig: { ...syncBody(repository.id).syncConfig, provider: "intercom" },
        },
      },
      { headers },
    );
    expect(intercom.status).toBe(400);
    expect(await intercom.json()).toMatchObject({ error: "content_sync_items_required" });

    const noFolder = await routeFor().$put(
      {
        query: {},
        param,
        json: {
          ...syncBody(repository.id),
          syncConfig: { ...syncBody(repository.id).syncConfig, providerFolder: "" },
        },
      },
      { headers },
    );
    expect(noFolder.status).toBe(400);
    expect(await noFolder.json()).toMatchObject({ error: "content_sync_provider_folder_required" });
  });

  it("asks for settings before Sync now and is not offered on external projects", async () => {
    const { admin, project } = await seedWorkspace();
    const external = await seedWorkspace({ source: "external_tms" });
    const headers = await projectFixture.authHeadersFor(admin);

    const run = await routeFor().runs.$post(
      { query: {}, param: paramFor(admin, project.id) },
      { headers },
    );
    expect(run.status).toBe(404);

    const externalRun = await routeFor().runs.$post(
      { query: {}, param: paramFor(external.admin, external.project.id) },
      { headers: await projectFixture.authHeadersFor(external.admin) },
    );
    expect(externalRun.status).toBe(400);

    const externalHeaders = await projectFixture.authHeadersFor(external.admin);
    const read = await routeFor().$get(
      { query: {}, param: paramFor(external.admin, external.project.id) },
      { headers: externalHeaders },
    );
    expect(read.status).toBe(400);
    expect(await read.json()).toMatchObject({ error: "content_sync_not_supported" });
  });

  it("refuses a sync that an active content sync automation already covers", async () => {
    const { admin, organization, project, repository } = await seedWorkspace();
    await seedGitHubSync({
      organizationId: project.organizationId,
      projectId: project.id,
      repositoryId: repository.id,
    });
    const headers = await projectFixture.authHeadersFor(admin);
    const body = syncBody(repository.id);
    await db.insert(schema.workspaceAutomations).values({
      organizationId: organization.id,
      kind: "content_sync",
      name: "Sync acme/web",
      instructions: "",
      projectId: project.id,
      syncConfig: { ...body.syncConfig, resourceKey: "acme/web" },
      syncFingerprint: contentSyncFingerprintFromConfig({
        ...body.syncConfig,
        resourceKey: "acme/web",
      }),
    });

    const saved = await routeFor().$put(
      { query: {}, param: paramFor(admin, project.id), json: body },
      { headers },
    );

    expect(saved.status).toBe(409);
    expect(await saved.json()).toMatchObject({ error: "content_sync_automation_overlap" });
  });

  it("answers a malformed connection id as a missing repository", async () => {
    const { admin, project, repository } = await seedWorkspace();
    await seedGitHubSync({
      organizationId: project.organizationId,
      projectId: project.id,
      repositoryId: repository.id,
    });
    const headers = await projectFixture.authHeadersFor(admin);

    const saved = await routeFor().$put(
      { query: {}, param: paramFor(admin, project.id), json: syncBody("not-a-uuid") },
      { headers },
    );

    expect(saved.status).toBe(400);
    expect(await saved.json()).toMatchObject({ error: "content_sync_connection_required" });
  });

  describe("Bitbucket", () => {
    const repository = {
      uuid: "{11111111-1111-4111-8111-111111111111}",
      full_name: "acme/site",
      name: "site",
      mainbranch: { name: "main" },
    };

    function json(value: unknown, status = 200) {
      return new Response(JSON.stringify(value), { status });
    }

    /**
     * Bitbucket Cloud answering a token that reads one repository; `hooks` says how adding a
     * webhook goes. Answers the calls made, for checking webhook adds and removals.
     */
    function stubBitbucket(options: { hooks?: "allowed" | "forbidden" } = {}) {
      const calls: { method: string; path: string; body: unknown }[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          const method = init?.method ?? "GET";
          calls.push({
            method,
            path: url.pathname,
            body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
          });
          if (url.pathname === "/2.0/user/workspaces") {
            return json({ values: [{ workspace: { slug: "acme" } }] });
          }
          if (url.pathname === "/2.0/repositories/acme") {
            return json({ values: [repository] });
          }
          // Bitbucket ignores the case of a repository path.
          if (url.pathname.toLowerCase() === "/2.0/repositories/acme/site") {
            return json(repository);
          }
          if (url.pathname.toLowerCase() === "/2.0/repositories/acme/site/hooks") {
            return options.hooks === "forbidden" ? json({}, 403) : json({ uuid: "{hook-1}" }, 201);
          }
          if (url.pathname.toLowerCase().startsWith("/2.0/repositories/acme/site/hooks/")) {
            return new Response(null, { status: 204 });
          }
          return json({}, 404);
        }),
      );
      return calls;
    }

    function signedPush(projectId: string, branch: string, signature?: string, hook?: string) {
      const body = JSON.stringify({
        repository: { uuid: repository.uuid },
        push: { changes: [{ new: { type: "branch", name: branch } }] },
      });
      const sign = createHmac("sha256", bitbucketWebhookSecret(projectId))
        .update(body)
        .digest("hex");
      return app.request(
        `http://localhost/api/webhooks/bitbucket/content-sync/${encodeURIComponent(projectId)}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-event-key": "repo:push",
            "x-hub-signature": signature ?? `sha256=${sign}`,
            ...(hook ? { "x-hook-uuid": hook } : {}),
          },
          body,
        },
      );
    }

    function bitbucketBody(overrides: Record<string, unknown> = {}) {
      return {
        schedule: "manual" as const,
        syncConfig: {
          provider: "bitbucket" as const,
          connectionId: repository.uuid,
          resourceKey: "Acme/Site",
          providerFolder: "locales",
          projectFolder: "bitbucket/acme/site",
          pathTemplate: "{{locale}}.json",
          ...overrides,
        },
      };
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("lists the workspace connection's repositories and saves a sync", async () => {
      stubBitbucket();
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      loadBitbucketAccessMock.mockResolvedValue(ok({ accessToken: "bitbucket-token" }));

      const connections = await routeFor().connections.$get({ param, query: {} }, { headers });
      const body = await connections.json();
      expect(body).toMatchObject({
        bitbucket: { connected: true, needsReconnect: false, available: true },
      });
      expect("connections" in body && body.connections).toContainEqual({
        provider: "bitbucket",
        connectionId: repository.uuid,
        resourceKey: "acme/site",
        branch: "main",
        canSend: null,
        canRead: true,
      });

      const put = await routeFor().$put({ query: {}, param, json: bitbucketBody() }, { headers });
      expect(put.status).toBe(200);
      const putBody = (await put.json()) as { sync: { syncConfig: Record<string, unknown> } };
      expect(putBody.sync.syncConfig).toMatchObject({
        provider: "bitbucket",
        resourceKey: "acme/site",
        pathTemplate: "{{locale}}.json",
      });
    });

    it("saves a commit message, keeps it when a save leaves it out, and clears it", async () => {
      stubBitbucket();
      loadBitbucketAccessMock.mockResolvedValue(ok({ accessToken: "bitbucket-token" }));
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      const save = async (commitMessage?: string) => {
        const json = bitbucketBody(commitMessage === undefined ? {} : { commitMessage });
        const response = await routeFor().$put({ query: {}, param, json }, { headers });
        const body = (await response.json()) as {
          sync?: { syncConfig: { commitMessage?: string } };
        };
        return { status: response.status, commitMessage: body.sync?.syncConfig.commitMessage };
      };

      const saved = { status: 200, commitMessage: "WEB-12 Texts" };
      expect(await save(" WEB-12 Texts ")).toEqual(saved);
      // An app from before the setting does not send it.
      expect(await save()).toEqual(saved);
      expect((await save("Two\nlines")).status).toBe(400);
      expect((await save("x".repeat(201))).status).toBe(400);
      expect(await save("")).toEqual({ status: 200, commitMessage: undefined });
    });

    it("refuses a repository whose path now names another one, or a workspace with no connection", async () => {
      stubBitbucket();
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);

      const unconnected = await routeFor().$put(
        { query: {}, param, json: bitbucketBody() },
        { headers },
      );
      expect(unconnected.status).toBe(400);
      expect(await unconnected.json()).toMatchObject({
        error: "content_sync_bitbucket_not_connected",
      });

      loadBitbucketAccessMock.mockResolvedValue(ok({ accessToken: "bitbucket-token" }));
      const replaced = await routeFor().$put(
        {
          query: {},
          param,
          json: bitbucketBody({ connectionId: "{22222222-2222-4222-8222-222222222222}" }),
        },
        { headers },
      );
      expect(replaced.status).toBe(400);
      expect(await replaced.json()).toMatchObject({
        error: "content_sync_bitbucket_repository_not_found",
      });
    });

    it("adds a push webhook when Sync on push is on, runs on a push to the branch, and removes it when off", async () => {
      const calls = stubBitbucket();
      loadBitbucketAccessMock.mockResolvedValue(ok({ accessToken: "bitbucket-token" }));
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);

      const saved = await routeFor().$put(
        { query: {}, param, json: bitbucketBody({ syncOnPush: true }) },
        { headers },
      );
      expect(saved.status).toBe(200);
      const savedBody = (await saved.json()) as { sync: { syncConfig: Record<string, unknown> } };
      expect(savedBody.sync.syncConfig).toMatchObject({
        syncOnPush: true,
        bitbucketWebhookId: "{hook-1}",
      });
      const added = calls.find((call) => call.method === "POST" && call.path.endsWith("/hooks"));
      expect(added?.body).toMatchObject({
        url: `https://app.example.test/api/webhooks/bitbucket/content-sync/${project.id}`,
        events: ["repo:push"],
        active: true,
      });
      // Saving again with the same repository keeps the webhook rather than adding another.
      await routeFor().$put(
        { query: {}, param, json: bitbucketBody({ syncOnPush: true }) },
        { headers },
      );
      expect(calls.filter((call) => call.method === "POST").length).toBe(1);

      enqueue.mockClear();
      expect((await signedPush(project.id, "feature/x")).status).toBe(204);
      expect(enqueue).not.toHaveBeenCalled();
      expect((await signedPush(project.id, "main", "sha256=" + "0".repeat(64))).status).toBe(401);
      expect((await signedPush(project.id, "main")).status).toBe(202);
      expect(enqueue).toHaveBeenCalledTimes(1);
      const runs = await routeFor().$get({ query: {}, param }, { headers });
      const runsBody = (await runs.json()) as { contentSync: { runs: { trigger: string }[] } };
      expect(runsBody.contentSync.runs[0]?.trigger).toBe("push");

      // A push during that run starts nothing now, and waits for the run to end.
      expect((await signedPush(project.id, "main")).status).toBe(202);
      expect(enqueue).toHaveBeenCalledTimes(1);
      const [waiting] = await db
        .select({ pushWaitingAt: schema.projectContentSyncs.pushWaitingAt })
        .from(schema.projectContentSyncs)
        .where(eq(schema.projectContentSyncs.projectId, project.id));
      expect(waiting?.pushWaitingAt).toBeInstanceOf(Date);

      await db
        .update(schema.projectContentSyncRuns)
        .set({ status: "succeeded", completedAt: new Date() })
        .where(eq(schema.projectContentSyncRuns.projectId, project.id));
      const off = await routeFor().$put({ query: {}, param, json: bitbucketBody() }, { headers });
      const offBody = (await off.json()) as { sync: { syncConfig: Record<string, unknown> } };
      expect(offBody.sync.syncConfig.bitbucketWebhookId).toBeUndefined();
      expect(
        calls.some(
          (call) =>
            call.method === "DELETE" && call.path.toLowerCase().endsWith("/hooks/%7bhook-1%7d"),
        ),
      ).toBe(true);
      // Pushes are ignored once Sync on push is off.
      expect((await signedPush(project.id, "main")).status).toBe(204);
    });

    it("starts only the sync that a webhook belongs to", async () => {
      stubBitbucket();
      const { admin, project } = await seedWorkspace();
      const add = (id: string, folder: string) =>
        saveProjectContentSync({
          organizationId: project.organizationId,
          projectId: project.id,
          syncConfig: {
            ...bitbucketBody().syncConfig,
            branch: "main",
            providerFolder: folder,
            projectFolder: folder,
            syncOnPush: true,
            bitbucketWebhookId: `{${id}}`,
          },
          schedule: "manual",
          userId: null,
        });
      await add("web", "web");
      const docs = await add("docs", "docs");
      if (!docs.ok) {
        throw new Error(docs.error.code);
      }

      expect((await signedPush(project.id, "main", undefined, "docs")).status).toBe(202);
      expect(enqueue).toHaveBeenCalledTimes(1);
      const response = await routeFor().$get(
        { param: paramFor(admin, project.id), query: { syncId: docs.value.id } },
        { headers: await projectFixture.authHeadersFor(admin) },
      );
      expect(await response.json()).toMatchObject({
        contentSync: { runs: [{ trigger: "push", status: "running" }] },
      });
    });

    it("refuses to save Sync on push when Bitbucket won't add the webhook", async () => {
      stubBitbucket({ hooks: "forbidden" });
      loadBitbucketAccessMock.mockResolvedValue(ok({ accessToken: "bitbucket-token" }));
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);

      const saved = await routeFor().$put(
        { query: {}, param, json: bitbucketBody({ syncOnPush: true }) },
        { headers },
      );

      expect(saved.status).toBe(400);
      expect(await saved.json()).toMatchObject({ error: "content_sync_bitbucket_webhook_failed" });
    });

    it("says Bitbucket must be connected again when the connection lapsed", async () => {
      stubBitbucket();
      loadBitbucketAccessMock.mockResolvedValue(
        err({ code: "bitbucket_needs_reconnect", message: "Reconnect Bitbucket in Integrations." }),
      );
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);

      const connections = await routeFor().connections.$get({ param, query: {} }, { headers });
      expect(await connections.json()).toMatchObject({
        bitbucket: { connected: true, needsReconnect: true, available: false },
      });
      const saved = await routeFor().$put({ query: {}, param, json: bitbucketBody() }, { headers });
      expect(saved.status).toBe(400);
      expect(await saved.json()).toMatchObject({ error: "content_sync_bitbucket_needs_reconnect" });
    });
  });

  describe("Contentful", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    async function seedContentful() {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string | URL) =>
          new URL(url).pathname.endsWith("/environments/master/content_types")
            ? Response.json({
                total: 2,
                items: [
                  { sys: { id: "article" }, name: "Article", fields: [] },
                  { sys: { id: "page" }, name: "Landing page", fields: [] },
                ],
              })
            : Response.json({ message: "Not found" }, { status: 404 }),
        ),
      );
      const { admin, organization, project } = await seedWorkspace();
      const { connection } = await createContentfulConnection({
        organizationId: organization.id,
        userId: project.createdByUserId!,
        displayName: "Marketing site",
        spaceId: "space",
        environmentId: "master",
        contentTypeIds: [],
        fieldConfig: {},
        accessToken: "token",
      });
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      const save = (config: Record<string, unknown> = {}) =>
        routeFor().$put(
          {
            query: {},
            param,
            json: {
              schedule: "daily",
              syncConfig: {
                provider: "contentful",
                connectionId: connection.id,
                resourceKey: "Another name",
                providerFolder: "",
                projectFolder: "contentful/site",
                contentTypeIds: ["page", "article"],
                branch: "main",
                ...config,
              },
            },
          },
          { headers },
        );
      return { connection, headers, param, save };
    }

    it("lists the connections with the content types of one, and saves a sync", async () => {
      const { connection, headers, param, save } = await seedContentful();
      const listed = await routeFor().connections.$get({ param, query: {} }, { headers });
      expect(await listed.json()).toMatchObject({
        contentful: {
          connections: [
            {
              id: connection.id,
              name: "Marketing site",
              spaceId: "space",
              environmentId: "master",
            },
          ],
          connectionId: connection.id,
          contentTypes: [
            { id: "article", name: "Article" },
            { id: "page", name: "Landing page" },
          ],
        },
      });

      const saved = await save();
      expect(saved.status).toBe(200);
      const { sync } = (await saved.json()) as { sync: { syncConfig: Record<string, unknown> } };
      expect(sync.syncConfig).toMatchObject({
        provider: "contentful",
        resourceKey: "Marketing site",
        contentTypeIds: ["article", "page"],
      });
      expect(sync.syncConfig).not.toHaveProperty("branch");
    });

    it.each([
      [{ contentTypeIds: [] }, "content_sync_content_types_required"],
      [{ contentTypeIds: ["article", "gone"] }, "content_sync_content_type_missing"],
      [{ connectionId: randomUUID() }, "content_sync_contentful_connection_removed"],
    ])("refuses %o", async (config, error) => {
      const { save } = await seedContentful();
      const refused = await save(config);
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({ error });
    });

    it("has the connection's webhook report what a sync on publish brings in", async () => {
      const { connection, save } = await seedContentful();
      const sent: { method?: string; topics: string[]; filters: unknown[] }[] = [];
      const contentTypes = globalThis.fetch;
      let status = 201;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string | URL, init?: RequestInit) => {
          if (!new URL(url).pathname.includes("/webhook_definitions")) {
            return contentTypes(url, init);
          }
          if (!init?.body) {
            return Response.json({ items: [] });
          }
          sent.push({ method: init.method, ...JSON.parse(init.body as string) });
          return Response.json({ sys: { id: "hook", version: 1 } }, { status });
        }),
      );
      await db
        .update(schema.contentfulConnections)
        .set({ contentTypeIds: ["article"] })
        .where(eq(schema.contentfulConnections.id, connection.id));

      const saved = await save({ syncOnPush: true, contentTypeIds: ["page"] });
      expect(saved.status).toBe(200);
      expect(await saved.json()).toMatchObject({ sync: { syncConfig: { syncOnPush: true } } });
      expect(sent).toMatchObject([
        {
          topics: ["Entry.publish"],
          filters: [
            { equals: [{ doc: "sys.environment.sys.id" }, "master"] },
            { in: [{ doc: "sys.contentType.sys.id" }, ["article", "page"]] },
          ],
        },
      ]);

      status = 403;
      const refused = await save({ syncOnPush: true, projectFolder: "contentful/other" });
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({
        error: "content_sync_contentful_webhook_failed",
      });
    });

    it("says that Contentful can't be reached, with the connections still listed", async () => {
      const { headers, param, save } = await seedContentful();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ message: "Expired" }, { status: 401 })),
      );
      expect(await (await save()).json()).toMatchObject({
        error: "content_sync_contentful_unavailable",
      });
      const listed = await routeFor().connections.$get({ param, query: {} }, { headers });
      expect(await listed.json()).toMatchObject({
        contentful: { connections: [{ name: "Marketing site" }], contentTypes: null },
      });
    });
  });

  describe("Connected services", () => {
    async function seedServices() {
      const { admin, organization, project } = await seedWorkspace();
      const colleague = projectFixture.createWorkosIdentityForOrganization(
        admin.organization,
        "admin",
      );
      await projectFixture.createLocalWorkosIdentity(colleague);
      const headers = await projectFixture.authHeadersFor(admin);
      const colleagueHeaders = await projectFixture.authHeadersFor(colleague);
      const param = paramFor(admin, project.id);
      const bodyOf = (syncConfig: Record<string, unknown>, schedule: "daily" | "hourly") => ({
        schedule,
        syncConfig: {
          provider: "notion" as const,
          connectionId: "own",
          resourceKey: "Anything",
          providerFolder: "",
          projectFolder: "anywhere",
          items: [
            {
              kind: "page" as const,
              id: "0b8f5c2e-6a1d-4e3f-9c7b-2d4a8e6f1b01",
              title: "Handbook",
            },
          ],
          ...syncConfig,
        },
      });
      return { admin, organization, project, colleague, headers, colleagueHeaders, param, bodyOf };
    }
    const connected = ok({ connected: true, needsReauthorization: false, apiKeyLast4: null });

    it("saves a Zendesk sync that stays out of the workspace's automations", async () => {
      const { organization, project, headers, param, bodyOf } = await seedServices();
      const connection = await createZendeskConnection({
        organizationId: organization.id,
        userId: project.createdByUserId!,
        displayName: "Acme Support",
        subdomain: "acme",
        helpCenterSubdomain: "acme-help",
        clientId: "client",
        clientSecret: "secret",
      });
      const listed = await routeFor().connections.$get({ param, query: {} }, { headers });
      expect(await listed.json()).toMatchObject({
        services: {
          zendesk: {
            status: "connected",
            connections: [
              { id: connection!.id, name: "Acme Support", detail: "acme-help.zendesk.com" },
            ],
          },
        },
      });

      const zendesk = { provider: "zendesk" as const, connectionId: connection!.id };
      const json = bodyOf({ ...zendesk, items: [], includeDrafts: true }, "daily");
      const saved = await routeFor().$post({ param, json }, { headers });
      expect(saved.status).toBe(201);
      expect(await saved.json()).toMatchObject({
        sync: {
          syncConfig: {
            resourceKey: "Acme Support",
            projectFolder: "zendesk/acme-help",
            includeDrafts: true,
          },
        },
      });

      expect(await listWorkspaceAutomations({ organizationId: organization.id })).toEqual([]);
      const own = await db
        .select()
        .from(schema.workspaceAutomations)
        .where(eq(schema.workspaceAutomations.organizationId, organization.id));
      expect(own).toMatchObject([{ status: "archived", projectId: project.id }]);

      // The whole help center comes in already, so a section of it would come in twice.
      const section = { kind: "section", id: "501", title: "First steps" };
      const clash = await routeFor().$post(
        { param, json: bodyOf({ ...zendesk, items: [section] }, "daily") },
        { headers },
      );
      expect(clash.status).toBe(409);
      expect(await clash.json()).toMatchObject({ error: "content_sync_items_taken" });

      const removed = await routeFor().$delete({ query: {}, param }, { headers });
      expect(removed.status).toBe(204);
      expect(
        await db
          .select()
          .from(schema.workspaceAutomations)
          .where(eq(schema.workspaceAutomations.organizationId, organization.id)),
      ).toEqual([]);
    });

    it("runs with the account of who chose the content", async () => {
      const { admin, colleague, headers, colleagueHeaders, param, bodyOf } = await seedServices();
      const refused = await routeFor().$post({ param, json: bodyOf({}, "daily") }, { headers });
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({
        error: "content_sync_service_not_connected",
      });

      getPipesAccountStatusMock.mockResolvedValue(connected);
      const saved = await routeFor().$post({ param, json: bodyOf({}, "daily") }, { headers });
      expect(await saved.json()).toMatchObject({
        sync: {
          syncConfig: {
            connectionId: admin.user.workosUserId,
            resourceKey: "Handbook",
            projectFolder: "notion",
          },
        },
      });

      // A colleague who only changes the schedule doesn't need Notion, and takes nothing over.
      getPipesAccountStatusMock.mockResolvedValue(
        ok({ connected: false, needsReauthorization: false, apiKeyLast4: null }),
      );
      const rescheduled = await routeFor().$put(
        { query: {}, param, json: bodyOf({}, "hourly") },
        { headers: colleagueHeaders },
      );
      expect(await rescheduled.json()).toMatchObject({
        sync: { schedule: "hourly", syncConfig: { connectionId: admin.user.workosUserId } },
      });

      getPipesAccountStatusMock.mockResolvedValue(connected);
      const items = [
        { kind: "page", id: "0b8f5c2e-6a1d-4e3f-9c7b-2d4a8e6f1b01", title: "Handbook" },
        { kind: "database", id: "0b8f5c2e-6a1d-4e3f-9c7b-2d4a8e6f1b02", title: "Articles" },
      ];
      const changed = await routeFor().$put(
        { query: {}, param, json: bodyOf({ items }, "hourly") },
        { headers: colleagueHeaders },
      );
      expect(await changed.json()).toMatchObject({
        sync: {
          syncConfig: { connectionId: colleague.user.workosUserId, resourceKey: "Handbook +1" },
        },
      });
    });

    it.each([
      ["the pages inside", { provider: "notion" }, { includeSubpages: true }],
      [
        "drafts",
        {
          provider: "sanity",
          container: { id: "abc123/production", title: "Site" },
          items: [{ kind: "document_type", id: "page", title: "Page" }],
        },
        { includeDrafts: true },
      ],
    ])("takes the sync over when a colleague adds %s", async (_added, sync, wider) => {
      const { admin, colleague, headers, colleagueHeaders, param, bodyOf } = await seedServices();
      getPipesAccountStatusMock.mockResolvedValue(connected);
      const saved = await routeFor().$post({ param, json: bodyOf(sync, "daily") }, { headers });
      expect(await saved.json()).toMatchObject({
        sync: { syncConfig: { connectionId: admin.user.workosUserId } },
      });

      const widened = { query: {}, param, json: bodyOf({ ...sync, ...wider }, "daily") };
      getPipesAccountStatusMock.mockResolvedValue(
        ok({ connected: false, needsReauthorization: false, apiKeyLast4: null }),
      );
      const refused = await routeFor().$put(widened, { headers: colleagueHeaders });
      expect(refused.status).toBe(400);

      getPipesAccountStatusMock.mockResolvedValue(connected);
      const changed = await routeFor().$put(widened, { headers: colleagueHeaders });
      expect(await changed.json()).toMatchObject({
        sync: { syncConfig: { connectionId: colleague.user.workosUserId, ...wider } },
      });
    });

    it("keeps the folder of a Help Center that got another name", async () => {
      const { headers, param, bodyOf } = await seedServices();
      getPipesAccountStatusMock.mockResolvedValue(connected);
      const body = (id: string, title: string) =>
        bodyOf({ provider: "intercom", container: { id, title }, items: [] }, "daily");
      await routeFor().$post({ param, json: body("77", "Support") }, { headers });
      const save = async (id: string, title: string) =>
        (await routeFor().$put({ query: {}, param, json: body(id, title) }, { headers })).json();
      expect(await save("77", "Help")).toMatchObject({
        sync: { syncConfig: { resourceKey: "Help", projectFolder: "intercom/support" } },
      });
      expect(await save("78", "Partners")).toMatchObject({
        sync: { syncConfig: { projectFolder: "intercom/partners" } },
      });
    });

    it("asks for a Help Center, and lets two syncs share one with other collections", async () => {
      const { headers, param, bodyOf } = await seedServices();
      getPipesAccountStatusMock.mockResolvedValue(connected);
      const save = (container: unknown, ...ids: string[]) =>
        routeFor().$post(
          {
            param,
            json: bodyOf(
              {
                provider: "intercom",
                container,
                items: ids.map((id) => ({ kind: "collection", id, title: "" })),
              },
              "daily",
            ),
          },
          { headers },
        );
      const missing = await save(undefined);
      expect(missing.status).toBe(400);
      expect(await missing.json()).toMatchObject({ error: "content_sync_items_required" });

      const helpCenter = { id: "77", title: "Harbour Help" };
      expect(await (await save(helpCenter, "11")).json()).toMatchObject({
        sync: {
          syncConfig: {
            resourceKey: "Harbour Help",
            projectFolder: "intercom/harbour-help",
            container: helpCenter,
          },
        },
      });
      expect((await save(helpCenter, "12")).status).toBe(201);
      expect((await save({ id: "78", title: "Partners" })).status).toBe(201);
      const everything = await save(helpCenter);
      expect(everything.status).toBe(409);
      expect(await everything.json()).toMatchObject({ error: "content_sync_items_taken" });
    });

    it("tells a Customer.io campaign from a broadcast with the same number", async () => {
      const { headers, param, bodyOf } = await seedServices();
      getPipesAccountStatusMock.mockResolvedValue(connected);
      const save = (kind: string) =>
        routeFor().$post(
          {
            param,
            json: bodyOf(
              { provider: "customer_io", items: [{ kind, id: "1", title: "Ferry welcome" }] },
              "daily",
            ),
          },
          { headers },
        );
      expect((await save("campaign")).status).toBe(201);
      expect((await save("broadcast")).status).toBe(201);
      const again = await save("campaign");
      expect(again.status).toBe(409);
      expect(await again.json()).toMatchObject({ error: "content_sync_items_taken" });
    });

    it("names a sync that brings in everything after its service", async () => {
      const { headers, param, bodyOf } = await seedServices();
      getPipesAccountStatusMock.mockResolvedValue(connected);
      const saved = await routeFor().$post(
        { param, json: bodyOf({ provider: "loops", items: [] }, "daily") },
        { headers },
      );
      expect(await saved.json()).toMatchObject({
        sync: { syncConfig: { resourceKey: "Loops", projectFolder: "loops" } },
      });
    });

    it("saves Storyblok folders, and refuses a folder inside one that comes in already", async () => {
      const { organization, headers, param, bodyOf } = await seedServices();
      const [connection] = await db
        .insert(schema.storyblokConnections)
        .values({
          organizationId: organization.id,
          displayName: "Harbour space",
          spaceId: "284716",
          pipesWorkosUserId: "user_ada",
        })
        .returning();
      const save = (id: string, connectionId = connection!.id) =>
        routeFor().$post(
          {
            param,
            json: bodyOf(
              { provider: "storyblok", connectionId, items: [{ kind: "folder", id, title: "" }] },
              "daily",
            ),
          },
          { headers },
        );
      expect(await (await save("news")).json()).toMatchObject({
        sync: {
          syncConfig: { resourceKey: "Harbour space", projectFolder: "storyblok/284716" },
        },
      });
      expect((await save("news/2026")).status).toBe(409);
      expect((await save("newsroom")).status).toBe(201);
      const removed = await save("places", crypto.randomUUID());
      expect(await removed.json()).toMatchObject({
        error: "content_sync_service_connection_removed",
      });
    });

    it("refuses a Google Drive folder that a colleague added", async () => {
      const { admin, organization, colleague, headers, param, bodyOf } = await seedServices();
      getPipesAccountStatusMock.mockResolvedValue(connected);
      const [theirs, own] = await db
        .insert(schema.googleDriveFolders)
        .values(
          [colleague, admin].map((person, index) => ({
            organizationId: organization.id,
            connectedByWorkosUserId: person.user.workosUserId,
            folderId: `drive-${index}`,
            name: `Folder ${index}`,
            pathLabel: "My Drive",
          })),
        )
        .returning();
      const save = (id: string) =>
        routeFor().$post(
          {
            param,
            json: bodyOf(
              { provider: "google_drive", items: [{ kind: "folder", id, title: "" }] },
              "daily",
            ),
          },
          { headers },
        );
      const refused = await save(theirs!.id);
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({ error: "content_sync_items_missing" });
      expect(await (await save(own!.id)).json()).toMatchObject({
        sync: { syncConfig: { resourceKey: "Folder 1" } },
      });
    });
  });

  describe("GitLab", () => {
    const access = {
      id: "33333333-3333-4333-8333-333333333333",
      accessToken: "glpat-test",
      baseUrl: "https://gitlab.example.test",
    };

    function gitlabProject(overrides: Partial<GitLabProject> = {}): GitLabProject {
      return {
        id: 42,
        name: "App",
        pathWithNamespace: "Acme/App",
        defaultBranch: "main",
        httpUrlToRepo: "https://gitlab.example.test/Acme/App.git",
        archived: false,
        accessLevel: 40,
        ...overrides,
      };
    }

    function gitlabBody(overrides: Record<string, unknown> = {}) {
      return {
        schedule: "manual" as const,
        syncConfig: {
          provider: "gitlab" as const,
          connectionId: "42",
          resourceKey: "acme/app",
          providerFolder: "locales",
          projectFolder: "gitlab/acme/app",
          branch: "release",
          pathTemplate: "{{locale}}.json",
          ...overrides,
        },
      };
    }

    /** GitLab answering webhook calls: each one added gets the next id, or all are refused. */
    function stubGitLabHooks(status = 201) {
      const hooks: { id: number; url: string; token: string }[] = [];
      forwardGitLabRequestMock.mockReset();
      forwardGitLabRequestMock.mockImplementation(
        async (request: { method: string; bodyJson: string }) => {
          if (request.method === "DELETE") {
            return { status: 204, body: Buffer.alloc(0) };
          }
          if (status !== 201) {
            return { status, body: Buffer.from("{}") };
          }
          hooks.push({ ...JSON.parse(request.bodyJson), id: hooks.length + 1 });
          return { status, body: Buffer.from(JSON.stringify({ id: hooks.length })) };
        },
      );
      return hooks;
    }

    function removedHooks() {
      return forwardGitLabRequestMock.mock.calls
        .map(([request]) => request as { method: string; path: string; baseUrl: string })
        .filter(({ method }) => method === "DELETE")
        .map(({ baseUrl, path }) => `${baseUrl}${path}`);
    }

    function push(
      hook: { url: string; token: string },
      {
        branch = "release",
        repositoryId = 42,
        after = "da1560886d4f094c3e6c9ef40349f7d38b5d27d7",
        event = "Push Hook",
      } = {},
    ) {
      return app.request(`http://localhost${new URL(hook.url).pathname}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-gitlab-event": event,
          "x-gitlab-token": hook.token,
        },
        body: JSON.stringify({
          ref: `refs/heads/${branch}`,
          after,
          project_id: repositoryId,
          project: { default_branch: "main" },
        }),
      });
    }

    async function seedGitLab() {
      const { admin, project } = await seedWorkspace();
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));
      getGitLabProjectMock.mockResolvedValue(ok(gitlabProject()));
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      const save = (overrides: Record<string, unknown> = {}) =>
        routeFor().$put({ query: {}, param, json: gitlabBody(overrides) }, { headers });
      return { project, headers, param, save };
    }

    it("adds a push webhook, runs on a push to the branch, and removes it when off", async () => {
      const hooks = stubGitLabHooks();
      const { project, headers, param, save } = await seedGitLab();

      const saved = await save({ syncOnPush: true });
      expect(saved.status).toBe(200);
      const [hook] = hooks;
      const { sync } = (await saved.json()) as {
        sync: { syncConfig: { gitlabWebhook: { id: number; key: string; serverUrl: string } } };
      };
      const address = { projectId: project.id, key: sync.syncConfig.gitlabWebhook.key };
      expect(sync.syncConfig.gitlabWebhook).toMatchObject({ id: 1, serverUrl: access.baseUrl });
      expect(hook).toMatchObject({
        url: gitlabWebhookUrl("https://app.example.test", address),
        token: gitlabWebhookSecret(address),
        push_events: true,
        tag_push_events: false,
        enable_ssl_verification: true,
      });
      expect(forwardGitLabRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          baseUrl: access.baseUrl,
          method: "POST",
          path: "/api/v4/projects/42/hooks",
        }),
      );
      // Saving again with the same repository keeps the webhook, whatever the client sends.
      await save({
        syncOnPush: true,
        gitlabWebhook: { id: 99, key: "chosen", serverUrl: "https://elsewhere.test" },
      });
      expect(hooks).toHaveLength(1);

      enqueue.mockClear();
      expect((await push({ ...hook!, token: "forged" })).status).toBe(401);
      expect((await push({ ...hook!, url: `${hook!.url}x` })).status).toBe(401);
      expect((await push(hook!, { branch: "main" })).status).toBe(204);
      expect((await push(hook!, { repositoryId: 7 })).status).toBe(204);
      expect((await push(hook!, { after: "0".repeat(40) })).status).toBe(204);
      expect((await push(hook!, { event: "Tag Push Hook" })).status).toBe(204);
      expect(enqueue).not.toHaveBeenCalled();
      expect((await push(hook!)).status).toBe(202);
      expect(enqueue).toHaveBeenCalledTimes(1);
      const runs = await routeFor().$get({ query: {}, param }, { headers });
      expect(await runs.json()).toMatchObject({ contentSync: { runs: [{ trigger: "push" }] } });

      await db
        .update(schema.projectContentSyncRuns)
        .set({ status: "succeeded", completedAt: new Date() })
        .where(eq(schema.projectContentSyncRuns.projectId, project.id));
      const off = await save();
      const offBody = (await off.json()) as { sync: { syncConfig: Record<string, unknown> } };
      expect(offBody.sync.syncConfig.gitlabWebhook).toBeUndefined();
      expect(removedHooks()).toEqual([`${access.baseUrl}/api/v4/projects/42/hooks/1`]);
      expect((await push(hook!)).status).toBe(204);
    });

    it("reads the default branch that the push names when the sync has none", async () => {
      const hooks = stubGitLabHooks();
      const { save } = await seedGitLab();
      await save({ syncOnPush: true, branch: undefined });
      enqueue.mockClear();

      expect((await push(hooks[0]!, { branch: "release" })).status).toBe(204);
      expect((await push(hooks[0]!, { branch: "main" })).status).toBe(202);
      expect(enqueue).toHaveBeenCalledTimes(1);
    });

    it("moves the webhook with the repository, and removes it with the sync", async () => {
      const hooks = stubGitLabHooks();
      const { headers, param, save } = await seedGitLab();
      await save({ syncOnPush: true });
      getGitLabProjectMock.mockResolvedValue(
        ok(gitlabProject({ id: 7, pathWithNamespace: "acme/docs" })),
      );

      await save({ syncOnPush: true, connectionId: "7", resourceKey: "acme/docs" });
      expect(hooks).toHaveLength(2);
      expect(removedHooks()).toEqual([`${access.baseUrl}/api/v4/projects/42/hooks/1`]);
      expect((await push(hooks[0]!)).status).toBe(204);

      expect((await routeFor().$delete({ query: {}, param }, { headers })).status).toBe(204);
      expect(removedHooks()).toContain(`${access.baseUrl}/api/v4/projects/7/hooks/2`);
    });

    it("never asks another server to remove a webhook after the connection moved", async () => {
      const hooks = stubGitLabHooks();
      const { save } = await seedGitLab();
      await save({ syncOnPush: true });
      loadGitLabConnectionCredentialsMock.mockResolvedValue(
        ok({ ...access, baseUrl: "https://new-gitlab.example.test" }),
      );

      const moved = await save({ syncOnPush: true });
      expect(await moved.json()).toMatchObject({
        sync: {
          syncConfig: { gitlabWebhook: { id: 2, serverUrl: "https://new-gitlab.example.test" } },
        },
      });
      expect(hooks).toHaveLength(2);
      expect(removedHooks()).toEqual([]);
    });

    it.each([
      [403, "content_sync_gitlab_webhook_refused"],
      [503, "content_sync_gitlab_webhook_failed"],
    ])("refuses to save Sync on push when GitLab answers %i", async (status, error) => {
      stubGitLabHooks(status);
      const { headers, param, save } = await seedGitLab();

      const saved = await save({ syncOnPush: true });

      expect(saved.status).toBe(400);
      expect(await saved.json()).toMatchObject({ error });
      const read = await routeFor().$get({ query: {}, param }, { headers });
      expect(await read.json()).toMatchObject({ contentSync: { sync: null } });
    });

    it("lists the workspace server's projects and saves a GitLab sync", async () => {
      const { admin, project, repository } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));
      listGitLabMembershipProjectsMock.mockResolvedValue(
        ok([gitlabProject({ id: 7, pathWithNamespace: "acme/zeta" }), gitlabProject()]),
      );
      getGitLabProjectMock.mockResolvedValue(ok(gitlabProject()));

      const connections = await routeFor().connections.$get({ param, query: {} }, { headers });
      expect(await connections.json()).toMatchObject({
        connections: [
          {
            provider: "github",
            connectionId: repository.id,
            resourceKey: "acme/web",
            branch: "main",
          },
          {
            provider: "gitlab",
            connectionId: "42",
            resourceKey: "Acme/App",
            branch: "main",
            canSend: true,
            canRead: true,
          },
          {
            provider: "gitlab",
            connectionId: "7",
            resourceKey: "acme/zeta",
            branch: "main",
            canSend: true,
            canRead: true,
          },
        ],
        contentful: { connections: [], connectionId: null, contentTypes: null },
        gitlab: { connected: true, available: true, connectionId: access.id, tokenCanSend: null },
        gitlabConnections: [],
        bitbucket: { connected: false, needsReconnect: false, available: false },
      });

      const saved = await routeFor().$put({ query: {}, param, json: gitlabBody() }, { headers });
      expect(saved.status).toBe(200);
      expect(
        ((await saved.json()) as { sync: { syncConfig: unknown } }).sync.syncConfig,
      ).toMatchObject({
        provider: "gitlab",
        connectionId: "42",
        // The server's own spelling of the path, which runs look up.
        resourceKey: "Acme/App",
        branch: "release",
        pathTemplate: "{{locale}}.json",
        // The connection the sync ran with is kept, so a later default change never moves it.
        gitlabConnectionId: access.id,
      });
      expect(getGitLabProjectMock).toHaveBeenCalledWith({
        ...access,
        pathWithNamespace: "acme/app",
      });

      // A sync can move to another service.
      const toGitHub = await routeFor().$put(
        { query: {}, param, json: syncBody(repository.id) },
        { headers },
      );
      expect(toGitHub.status).toBe(200);
    });

    it("marks projects the connection can only read, says when the token is read-only, and refuses a project whose files it can't read", async () => {
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));
      getGitLabTokenAbilitiesMock.mockResolvedValue(
        ok({ scopes: ["read_api", "read_repository"], canSend: false, expiresAt: null }),
      );
      listGitLabMembershipProjectsMock.mockResolvedValue(
        ok([
          gitlabProject({ accessLevel: 20 }),
          gitlabProject({ id: 7, pathWithNamespace: "acme/zeta", accessLevel: null }),
        ]),
      );

      const connections = await routeFor().connections.$get({ param, query: {} }, { headers });
      expect(await connections.json()).toMatchObject({
        connections: [
          expect.anything(),
          { provider: "gitlab", connectionId: "42", canSend: false, canRead: true },
          { provider: "gitlab", connectionId: "7", canSend: null, canRead: null },
        ],
        gitlab: { tokenCanSend: false },
      });

      // Whether the files can be read is settled by reading them, not by the reported role: a
      // Guest sees a private project but not its tree.
      getGitLabProjectMock.mockResolvedValue(ok(gitlabProject({ accessLevel: 10 })));
      canReadGitLabRepositoryMock.mockResolvedValue(ok(false));
      const refused = await routeFor().$put({ query: {}, param, json: gitlabBody() }, { headers });
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({ error: "content_sync_gitlab_access_too_low" });
      expect(canReadGitLabRepositoryMock).toHaveBeenCalledWith({ ...access, projectId: 42 });

      // A Guest on an internal project, or Developer through a shared group, reads fine.
      canReadGitLabRepositoryMock.mockResolvedValue(ok(true));
      const saved = await routeFor().$put({ query: {}, param, json: gitlabBody() }, { headers });
      expect(saved.status).toBe(200);

      // A saved project whose role fell below Reporter is listed as having no access.
      listGitLabMembershipProjectsMock.mockResolvedValue(ok([]));
      const { sync } = (await saved.json()) as { sync: { id: string } };
      const lowered = await routeFor().connections.$get(
        { param, query: { syncId: sync.id } },
        { headers },
      );
      expect(await lowered.json()).toMatchObject({
        connections: [expect.anything(), { connectionId: "42", canRead: false, canSend: false }],
      });
    });

    it("lists the projects of the connection asked for, and refuses one that isn't an id", async () => {
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));
      listGitLabMembershipProjectsMock.mockResolvedValue(ok([gitlabProject()]));

      const chosen = await routeFor().connections.$get(
        { param, query: { gitlabConnectionId: access.id } },
        { headers },
      );
      expect(chosen.status).toBe(200);
      expect(await chosen.json()).toMatchObject({
        gitlab: { connected: true, available: true, connectionId: access.id },
      });
      expect(loadGitLabConnectionCredentialsMock).toHaveBeenLastCalledWith({
        organizationId: project.organizationId,
        connectionId: access.id,
      });

      const malformed = await routeFor().connections.$get(
        { param, query: { gitlabConnectionId: "nope" } },
        { headers },
      );
      expect(malformed.status).toBe(400);

      // A saved project outside the listing is looked up only on the sync's own connection.
      getGitLabProjectMock.mockResolvedValue(ok(gitlabProject()));
      const saved = await routeFor().$put(
        { query: {}, param, json: gitlabBody({ gitlabConnectionId: access.id }) },
        { headers },
      );
      const { sync } = (await saved.json()) as { sync: { id: string } };
      listGitLabMembershipProjectsMock.mockResolvedValue(
        ok([gitlabProject({ id: 7, pathWithNamespace: "acme/zeta" })]),
      );
      getGitLabProjectMock.mockClear();
      const other = "44444444-4444-4444-8444-444444444444";
      await routeFor().connections.$get(
        { param, query: { gitlabConnectionId: other, syncId: sync.id } },
        { headers },
      );
      expect(getGitLabProjectMock).not.toHaveBeenCalled();
      await routeFor().connections.$get(
        { param, query: { gitlabConnectionId: access.id, syncId: sync.id } },
        { headers },
      );
      expect(getGitLabProjectMock).toHaveBeenCalledWith({
        ...access,
        pathWithNamespace: "Acme/App",
      });
    });

    it("says when the GitLab server's projects can't be listed", async () => {
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));
      listGitLabMembershipProjectsMock.mockResolvedValue(
        err({ code: "gitlab_request_failed", message: "down", status: 502 }),
      );

      const connections = await routeFor().connections.$get(
        { param: paramFor(admin, project.id), query: {} },
        { headers },
      );
      expect(await connections.json()).toMatchObject({
        gitlab: { connected: true, available: false },
      });
    });

    it("refuses a GitLab sync the workspace server can't confirm", async () => {
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      const save = async (body = gitlabBody()) => {
        const response = await routeFor().$put({ query: {}, param, json: body }, { headers });
        expect(response.status).toBe(400);
        return ((await response.json()) as { error: string }).error;
      };

      expect(await save(gitlabBody({ pathTemplate: undefined }))).toBe(
        "content_sync_path_template_required",
      );
      expect(await save(gitlabBody({ pathTemplate: "messages.json" }))).toBe(
        "content_sync_path_template_invalid",
      );

      expect(await save()).toBe("content_sync_gitlab_not_connected");

      loadGitLabConnectionCredentialsMock.mockResolvedValue(
        err({ code: "gitlab_connection_decrypt_failed", message: "unreadable" }),
      );
      expect(await save()).toBe("content_sync_gitlab_token_unreadable");

      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));
      getGitLabProjectMock.mockResolvedValue(err({ code: "gitlab_not_found", message: "gone" }));
      expect(await save()).toBe("content_sync_gitlab_project_not_found");

      getGitLabProjectMock.mockResolvedValue(
        err({ code: "gitlab_request_failed", message: "down", status: 502 }),
      );
      expect(await save()).toBe("content_sync_gitlab_unavailable");

      // A chosen connection that no longer exists is reported, never swapped for the default.
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(null));
      expect(await save(gitlabBody({ gitlabConnectionId: access.id }))).toBe(
        "content_sync_gitlab_connection_removed",
      );
      expect(loadGitLabConnectionCredentialsMock).toHaveBeenLastCalledWith({
        organizationId: project.organizationId,
        connectionId: access.id,
      });
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));

      // Another project now sits at the saved path, for example on a replaced server.
      getGitLabProjectMock.mockResolvedValue(ok(gitlabProject({ id: 99 })));
      expect(await save()).toBe("content_sync_gitlab_project_not_found");

      getGitLabProjectMock.mockResolvedValue(ok(gitlabProject({ archived: true })));
      expect(await save()).toBe("content_sync_gitlab_project_not_found");
    });

    it("shows unmatched files, the keys a run hid or found clashing, and source files sent", async () => {
      const { admin, project } = await seedWorkspace();
      const headers = await projectFixture.authHeadersFor(admin);
      const param = paramFor(admin, project.id);
      loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(access));
      getGitLabProjectMock.mockResolvedValue(ok(gitlabProject()));
      const saved = await routeFor().$put({ query: {}, param, json: gitlabBody() }, { headers });
      const { sync } = (await saved.json()) as { sync: { id: string } };
      const manyKeys = Array.from({ length: 25 }, (_, index) => `key.${index}`);
      await db.insert(schema.projectContentSyncRuns).values({
        syncId: sync.id,
        organizationId: project.organizationId,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        summary: {
          pulled: {
            uploaded: 1,
            skipped: 0,
            failed: 0,
            unmatched: 3,
            translationFiles: 1,
            commitSha: "abc",
            files: [
              { path: "gitlab/acme/app/en.json", clashes: ["home.title"], missingKeys: manyKeys },
              { path: "gitlab/acme/app/empty.json", missingKeys: [] },
            ],
          },
          pushed: { written: 0, sourceWritten: 1, pullRequestUrl: null },
        },
        completedAt: new Date(),
      });

      const listed = await routeFor().$get({ query: {}, param }, { headers });
      const body = (await listed.json()) as {
        contentSync: { runs: Array<Record<string, unknown>> };
      };
      expect(body.contentSync.runs[0]).toMatchObject({
        pulled: { uploaded: 1, skipped: 0, failed: 0, unmatched: 3 },
        hiddenKeys: [
          { path: "gitlab/acme/app/en.json", keys: manyKeys.slice(0, 20), keyCount: 25 },
        ],
        clashes: [{ path: "gitlab/acme/app/en.json", keys: ["home.title"], keyCount: 1 }],
        sourceWritten: 1,
        pullRequestUrl: null,
      });
    });
  });

  describe("sources", () => {
    type Workspace = Awaited<ReturnType<typeof seedWorkspace>>;

    async function readSources(identity: WorkosAuthIdentity, projectId: string) {
      const response = await routeFor().sources.$get(
        { param: paramFor(identity, projectId) },
        { headers: await projectFixture.authHeadersFor(identity) },
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      if (!("contentSources" in body)) {
        throw new Error("expected contentSources");
      }
      return body.contentSources;
    }

    async function addFile(
      { project }: Workspace,
      input: {
        path: string;
        surfaces: (string | null)[];
        branch?: string;
        isHidden?: boolean;
        apiKeyId?: string;
      },
    ) {
      const owner = { organizationId: project.organizationId, projectId: project.id };
      const [file] = await db
        .insert(schema.repositorySourceFiles)
        .values({
          ...owner,
          sourcePath: input.path,
          branchName: input.branch,
          isHidden: input.isHidden,
        })
        .returning();
      for (const [index, uploadSurface] of input.surfaces.entries()) {
        const [stored] = await db
          .insert(schema.storedFiles)
          .values({
            ...owner,
            id: `file_${randomUUID()}`,
            role: "source",
            sourceKind: "repository_file",
            storageProvider: "vercel_blob",
            storageKey: randomUUID(),
            storageUrl: "object://test/en.json",
            filename: "en.json",
            contentType: "application/json",
            byteSize: 2,
            sha256: "hash",
          })
          .returning();
        await db.insert(schema.repositorySourceFileVersions).values({
          ...owner,
          repositorySourceFileId: file!.id,
          sourcePath: input.path,
          storedFileId: stored!.id,
          uploadSurface,
          uploadedByApiKeyId: input.apiKeyId,
          createdAt: new Date(Date.UTC(2026, 0, 1 + index)),
        });
      }
    }

    async function addAutomation(
      { project }: Workspace,
      values: Partial<typeof schema.workspaceAutomations.$inferInsert>,
    ) {
      const [automation] = await db
        .insert(schema.workspaceAutomations)
        .values({
          organizationId: project.organizationId,
          projectId: project.id,
          name: "Automation",
          instructions: "",
          status: "active",
          ...values,
        })
        .returning();
      return automation!;
    }

    it("lists nothing for a new project", async () => {
      const { admin, project } = await seedWorkspace();
      expect(await readSources(admin, project.id)).toEqual({
        sources: [],
        files: [],
        newContent: "wait",
      });
    });

    it("groups files by who added their latest version", async () => {
      const workspace = await seedWorkspace();
      await addFile(workspace, { path: "app/a/en.json", surfaces: ["files_page"] });
      await addFile(workspace, { path: "app/b/en.json", surfaces: ["figma_plugin", "files_page"] });
      await addFile(workspace, { path: "design/home.json", surfaces: ["figma_plugin"] });
      await addFile(workspace, { path: "old.json", surfaces: [null] });
      await addFile(workspace, { path: "hidden.json", surfaces: ["mcp"], isHidden: true });
      await addFile(workspace, { path: "branch.json", surfaces: ["mcp"], branch: "feature" });

      const { files } = await readSources(workspace.admin, workspace.project.id);
      expect(files[0]).toEqual({
        origin: "uploads",
        fileCount: 2,
        peopleCount: 0,
        apiKeyNames: [],
        projectFolder: "app",
        lastAddedAt: "2026-01-02T00:00:00.000Z",
      });
      expect(files.slice(1).map((group) => [group.origin, group.projectFolder])).toEqual(
        expect.arrayContaining([
          ["figma", "design"],
          ["other", null],
        ]),
      );
      expect(files).toHaveLength(3);
    });

    it("lists the project sync with its files and what its last run left to look at", async () => {
      const workspace = await seedWorkspace();
      const { admin, project, repository } = workspace;
      await seedGitHubSync({
        organizationId: project.organizationId,
        projectId: project.id,
        repositoryId: repository.id,
      });
      const [sync] = await db
        .select()
        .from(schema.projectContentSyncs)
        .where(eq(schema.projectContentSyncs.projectId, project.id));
      await db.insert(schema.projectContentSyncRuns).values({
        syncId: sync!.id,
        organizationId: project.organizationId,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        summary: { pulled: { uploaded: 1, failed: 2 } },
        completedAt: new Date("2026-01-03T00:00:00Z"),
        createdAt: new Date("2026-01-03T00:00:00Z"),
      });
      await addFile(workspace, { path: "github/acme/web/en.json", surfaces: ["content_sync"] });

      const { sources, files } = await readSources(admin, project.id);
      expect(sources).toEqual([
        expect.objectContaining({
          setUpIn: "sync",
          service: "github",
          name: "acme/web",
          branch: "release",
          serviceFolder: "locales",
          projectFolder: "github/acme/web",
          fileCount: 1,
          trigger: "manual",
          status: "needs_look",
          cause: null,
          filesSkipped: 2,
          lastSyncedAt: "2026-01-03T00:00:00.000Z",
        }),
      ]);
      // Files a sync brings in are counted on the sync, not a second time.
      expect(files).toEqual([]);

      // A run that fails keeps the time of the one that worked.
      await db.insert(schema.projectContentSyncRuns).values({
        syncId: sync!.id,
        organizationId: project.organizationId,
        projectId: project.id,
        trigger: "manual",
        status: "failed",
        errorCode: "content_sync_folder_invalid",
        errorMessage: "The provider folder was not found in this repository.",
        completedAt: new Date("2026-01-05T00:00:00Z"),
        createdAt: new Date("2026-01-05T00:00:00Z"),
      });
      const afterFailure = await readSources(admin, project.id);
      expect(afterFailure.sources).toEqual([
        expect.objectContaining({
          status: "failed",
          cause: "folder_not_found",
          filesSkipped: 0,
          lastSyncedAt: "2026-01-03T00:00:00.000Z",
        }),
      ]);
      const single = await routeFor().$get(
        { param: paramFor(admin, project.id), query: {} },
        { headers: await projectFixture.authHeadersFor(admin) },
      );
      const body = await single.json();
      expect("contentSync" in body && body.contentSync.lastSyncedAt).toBe(
        "2026-01-03T00:00:00.000Z",
      );
    });

    it("lists GitHub repositories and automations, and only managers see them", async () => {
      const workspace = await seedWorkspace();
      const { admin, organization, project, repository } = workspace;
      await db.insert(schema.githubRepositoryAutomationSettings).values({
        organizationId: organization.id,
        githubInstallationRepositoryId: repository.id,
        settings: {
          workflows: {
            pushSource: { enabled: true, projectId: project.id },
            pullTranslations: { enabled: true, projectId: "project_other" },
          },
          trigger: { mode: "push", branches: ["main"] },
        },
      });
      const job = {
        organizationId: organization.id,
        githubInstallationRepositoryId: repository.id,
        githubInstallationId: repository.githubInstallationId,
        githubRepositoryId: repository.githubRepositoryId,
        configVersion: 1,
        triggerMode: "push" as const,
      };
      await db.insert(schema.githubRepositoryAutomationJobs).values([
        {
          ...job,
          idempotencyKey: randomUUID(),
          status: "succeeded",
          createdAt: new Date("2025-12-30T00:00:00Z"),
          completedAt: new Date("2025-12-30T00:01:00Z"),
        },
        {
          ...job,
          idempotencyKey: randomUUID(),
          status: "failed",
          createdAt: new Date("2026-01-01T00:00:00Z"),
          completedAt: new Date("2026-01-01T00:01:00Z"),
        },
        // A push to another branch.
        {
          ...job,
          idempotencyKey: randomUUID(),
          status: "skipped",
          createdAt: new Date("2026-01-02T00:00:00Z"),
        },
      ]);
      const zendesk = await addAutomation(workspace, {
        name: "Help center",
        triggerConfig: { mode: "scheduled", schedule: { cadence: "daily" } },
        toolConfig: { zendesk: { enabled: true } },
      });
      await db.insert(schema.workspaceAutomationRuns).values({
        automationId: zendesk.id,
        organizationId: organization.id,
        triggerSource: "scheduled",
        status: "succeeded",
        completedAt: new Date("2026-01-04T00:00:00Z"),
      });
      await addAutomation(workspace, {
        name: "Translate new files",
        triggerConfig: { mode: "source_upload" },
        toolConfig: {
          createNativeTmsJob: { enabled: true },
          assignTranslateWithAgent: { enabled: true },
        },
      });
      await addAutomation(workspace, {
        name: "Old",
        status: "archived",
        toolConfig: { notion: { enabled: true } },
      });
      await addAutomation(workspace, {
        name: "Notes",
        status: "paused",
        toolConfig: { notion: { enabled: true } },
      });
      await addFile(workspace, { path: "help/faq.json", surfaces: ["zendesk_automation"] });
      const [apiKey] = await db
        .insert(schema.organizationApiKeys)
        .values({
          organizationId: organization.id,
          name: "Release pipeline",
          keyHash: `hash_${randomUUID()}`,
          keyPrefix: "hl_test",
        })
        .returning();
      await addFile(workspace, {
        path: "android/strings.json",
        surfaces: ["public_api"],
        apiKeyId: apiKey!.id,
      });

      const managed = await readSources(admin, project.id);
      expect(managed.newContent).toBe("ai");
      expect(managed.files).toEqual([
        expect.objectContaining({
          origin: "api",
          fileCount: 1,
          projectFolder: "android",
          apiKeyNames: ["Release pipeline"],
        }),
      ]);
      expect(managed.sources).toHaveLength(3);
      expect(managed.sources).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            setUpIn: "github_integration",
            targetId: repository.githubRepositoryId,
            name: "acme/web",
            bringsIn: true,
            sendsBack: false,
            trigger: "push",
            branch: "main",
            status: "failed",
            lastSyncedAt: "2025-12-30T00:01:00.000Z",
          }),
          expect.objectContaining({
            setUpIn: "automation",
            targetId: zendesk.id,
            service: "zendesk",
            trigger: "daily",
            newContent: "ai",
            projectFolder: "help",
            fileCount: 1,
            status: "synced",
            lastSyncedAt: "2026-01-04T00:00:00.000Z",
          }),
          expect.objectContaining({ service: "notion", name: "Notes", status: "paused" }),
        ]),
      );

      const member = projectFixture.createWorkosIdentityForOrganization(
        admin.organization,
        "member",
      );
      await projectFixture.authHeadersFor(member);
      await db.insert(schema.teamMemberships).values({
        teamId: project.teamId!,
        userId: await projectFixture.getLocalUserId(member.user.workosUserId),
        role: "member",
      });
      const seen = await readSources(member, project.id);
      expect(seen.sources).toEqual([]);
      expect(seen.newContent).toBe("ai");
      expect(seen.files).toHaveLength(2);
      expect(seen.files).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ origin: "zendesk", fileCount: 1, projectFolder: "help" }),
          expect.objectContaining({ origin: "api", fileCount: 1, apiKeyNames: [] }),
        ]),
      );
    });

    it("lists the content sync steps of active visual workflows", async () => {
      const { admin, organization, project, repository } = await seedWorkspace();
      const definition = parseVisualWorkflowV3Definition({
        ...createEmptyVisualWorkflowDefinition("Nightly web sync"),
        nodes: [
          {
            id: "start",
            type: "trigger.manual",
            config: { kind: "trigger.manual" },
          },
          {
            id: "sync",
            type: "action.content_sync",
            config: {
              kind: "action.content_sync",
              projectId: project.id,
              provider: "github",
              connectionId: repository.id,
              resourceKey: "acme/web",
              providerFolder: "locales",
              projectFolder: "web",
            },
          },
        ],
        edges: [],
      });
      await db.insert(schema.visualWorkflows).values({
        organizationId: organization.id,
        name: "Nightly web sync",
        status: "active",
        definition,
        publishedDefinition: definition,
        publishedVersion: 1,
      });

      const { sources } = await readSources(admin, project.id);
      expect(sources).toEqual([
        expect.objectContaining({
          setUpIn: "workflow",
          name: "Nightly web sync",
          resource: "acme/web",
          projectFolder: "web",
          trigger: "manual",
          status: "never",
        }),
      ]);
    });

    it("sums up the syncs of each service for Integrations", async () => {
      const { admin, organization, project, repository } = await seedWorkspace();
      const readAccounts = async (identity: WorkosAuthIdentity) =>
        client.api.orgs[":organizationSlug"]["account-syncs"].$get(
          { param: { organizationSlug: identity.organization.slug ?? "missing-slug" } },
          { headers: await projectFixture.authHeadersFor(identity) },
        );
      expect(await (await readAccounts(admin)).json()).toEqual({ accountSyncs: [] });

      const owner = { organizationId: organization.id, projectId: project.id };
      const addSync = async (
        provider: string,
        connectionId: string,
        runs: { status: "succeeded" | "failed" | "running"; day: number; failed?: number }[],
      ) => {
        const [sync] = await db
          .insert(schema.projectContentSyncs)
          .values({
            ...owner,
            syncConfig: {
              ...syncBody(connectionId).syncConfig,
              provider,
              resourceKey: "acme/web",
              projectFolder: `${provider}/${randomUUID()}`,
            },
          })
          .returning();
        await db.insert(schema.projectContentSyncRuns).values(
          runs.map(({ status, day, failed = 0 }) => ({
            ...owner,
            syncId: sync!.id,
            trigger: "manual" as const,
            status,
            summary: status === "succeeded" ? { pulled: { uploaded: 1, failed } } : null,
            createdAt: new Date(Date.UTC(2026, 0, day)),
            completedAt: status === "running" ? null : new Date(Date.UTC(2026, 0, day)),
          })),
        );
      };
      await addSync("github", repository.id, [
        { status: "succeeded", day: 1 },
        { status: "failed", day: 2 },
        // It runs again, and until that ends it is still one that stopped.
        { status: "running", day: 3 },
      ]);
      await addSync("github", repository.id, [{ status: "succeeded", day: 4, failed: 2 }]);
      await addSync("gitlab", "42", [{ status: "succeeded", day: 5 }]);
      // A member's own account, so nobody else sees how it does.
      await addSync("notion", "user_someone_else", [{ status: "failed", day: 5 }]);
      await addSync("hubspot", "user_someone_else", [{ status: "failed", day: 5 }]);
      await addSync("google_drive", admin.user.workosUserId, [{ status: "failed", day: 5 }]);

      expect(await (await readAccounts(admin)).json()).toEqual({
        accountSyncs: [
          {
            provider: "github",
            lastSyncedAt: "2026-01-04T00:00:00.000Z",
            stopped: 1,
            needLook: 1,
          },
          { provider: "gitlab", lastSyncedAt: "2026-01-05T00:00:00.000Z", stopped: 0, needLook: 0 },
          { provider: "google_drive", lastSyncedAt: null, stopped: 1, needLook: 0 },
        ],
      });
    });

    it("is for native projects", async () => {
      const { admin, project } = await seedWorkspace({ source: "external_tms" });
      const response = await routeFor().sources.$get(
        { param: paramFor(admin, project.id) },
        { headers: await projectFixture.authHeadersFor(admin) },
      );
      expect(response.status).toBe(400);
    });
  });
});
