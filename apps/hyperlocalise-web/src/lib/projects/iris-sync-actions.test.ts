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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const mocks = vi.hoisted(() => ({
  discoverZendeskHelpCenter: vi.fn(),
  getZendeskConnection: vi.fn(),
  loadZendeskClient: vi.fn(),
}));

// No one has a Bitbucket or service account, and nothing asks WorkOS for one.
vi.mock("@/lib/bitbucket/pipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bitbucket/pipes")>()),
  loadBitbucketAccess: async () => err({ code: "bitbucket_not_connected", message: "" }),
}));

vi.mock("@/lib/pipes/accounts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pipes/accounts")>()),
  getPipesAccountStatus: async () =>
    ok({ connected: false, needsReauthorization: false, apiKeyLast4: null }),
}));

vi.mock("@/lib/zendesk/connections", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/zendesk/connections")>()),
  ...mocks,
}));

import { runIrisProjectAction } from "./iris-project-actions";

const fixture = createAuthTestFixture();
const enqueue = vi.fn(async () => ({ ids: ["run_1"] }));

/** A project, the admin who asks, and a GitHub repository it can sync. */
async function seed() {
  const { organization, user } = await fixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Iris sync",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  const number = BigInt(`0x${randomUUID().slice(0, 8)}`).toString();
  await db.insert(schema.githubInstallations).values({
    organizationId: organization.id,
    githubInstallationId: `7${number}`,
    githubAppId: "123",
    accountLogin: "acme",
    accountType: "Organization",
  });
  const [repository] = await db
    .insert(schema.githubInstallationRepositories)
    .values({
      organizationId: organization.id,
      githubInstallationId: `7${number}`,
      githubRepositoryId: `6${number}`,
      owner: "acme",
      name: "web",
      fullName: "acme/web",
      private: true,
      archived: false,
      defaultBranch: "main",
      enabled: true,
    })
    .returning();

  const run = (action: string, payload: Record<string, unknown> = {}) =>
    runIrisProjectAction(
      `content_sync_${action}`,
      { ...payload, organizationId: organization.id, userId: user.id, projectId: project!.id },
      {
        translationBuildQueue: { enqueue },
        projectContentSyncQueue: { enqueue },
        origin: "https://app.example",
      },
    );
  const settings = (projectFolder: string) => ({
    schedule: "hourly",
    syncConfig: {
      provider: "github",
      connectionId: repository!.id,
      resourceKey: "acme/web",
      providerFolder: "locales",
      projectFolder,
      branch: "main",
      pathTemplate: "{{locale}}.json",
    },
  });
  const makeTranslator = () =>
    db
      .update(schema.organizationMemberships)
      .set({ role: "translator" })
      .where(
        and(
          eq(schema.organizationMemberships.organizationId, organization.id),
          eq(schema.organizationMemberships.userId, user.id),
        ),
      )
      .then(() =>
        db
          .insert(schema.teamMemberships)
          .values({ teamId: team.id, userId: user.id, role: "member" })
          .onConflictDoNothing(),
      );
  return { run, settings, repository: repository!, makeTranslator };
}

async function addedSyncId(seeded: Awaited<ReturnType<typeof seed>>) {
  const added = await seeded.run("create", seeded.settings("web"));
  expect(added.status).toBe(201);
  return (added.body.result as { sync: { id: string } }).sync.id;
}

describe("runIrisProjectAction content_sync", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => fixture.cleanup());

  it("adds, changes, runs and removes a sync", async () => {
    const seeded = await seed();
    const { run, settings } = seeded;
    expect(await run("get")).toEqual({
      status: 200,
      body: { result: { contentSync: { sync: null, runs: [], lastSyncedAt: null } } },
    });

    const syncId = await addedSyncId(seeded);
    expect(await run("update", { ...settings("web"), schedule: "daily", syncId })).toMatchObject({
      status: 200,
      body: { result: { sync: { id: syncId, schedule: "daily" } } },
    });
    expect(await run("sources")).toMatchObject({
      status: 200,
      body: { result: { contentSources: { sources: expect.any(Array) } } },
    });

    expect(await run("run", { syncId })).toMatchObject({
      status: 202,
      body: { result: { run: { status: "running", trigger: "manual" } } },
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(await run("run", { syncId })).toMatchObject({
      status: 409,
      body: { message: "A sync is already running" },
    });
    expect(await run("delete", { syncId })).toMatchObject({
      status: 409,
      body: { error: "content_sync_in_progress" },
    });

    await db
      .update(schema.projectContentSyncRuns)
      .set({ status: "succeeded", completedAt: new Date() })
      .where(eq(schema.projectContentSyncRuns.syncId, syncId));
    expect(await run("delete", { syncId })).toMatchObject({ status: 200 });
    expect(await run("get", { syncId })).toMatchObject({
      status: 404,
      body: { error: "content_sync_not_found" },
    });
  });

  it("lists what a sync can use", async () => {
    const { run, repository } = await seed();
    expect(await run("connections")).toMatchObject({
      status: 200,
      body: {
        result: {
          connections: [{ provider: "github", connectionId: repository.id }],
          services: { zendesk: { status: "not_connected" } },
        },
      },
    });
  });

  it("refuses a folder that another sync fills, and settings it can't read", async () => {
    const seeded = await seed();
    await addedSyncId(seeded);
    expect(await seeded.run("create", seeded.settings("web/app"))).toMatchObject({
      status: 409,
      body: { message: expect.any(String) },
    });
    expect(await seeded.run("create", { schedule: "hourly" })).toMatchObject({
      status: 400,
      body: { error: "invalid_content_sync_payload" },
    });
    expect(await seeded.run("get", { syncId: "first" })).toMatchObject({ status: 400 });
  });

  it("shows syncs to a translator, who can't change them", async () => {
    const seeded = await seed();
    await seeded.makeTranslator();
    expect((await seeded.run("get")).status).toBe(200);
    expect((await seeded.run("sources")).status).toBe(200);
    for (const action of ["connections", "zendesk_sections", "create", "update", "delete", "run"]) {
      expect(await seeded.run(action, seeded.settings("web"))).toMatchObject({
        status: 403,
        body: { error: "forbidden" },
      });
    }
  });

  it("lists the Help Center sections of the workspace's own Zendesk connections", async () => {
    const { run } = await seed();
    const connectionId = randomUUID();
    mocks.getZendeskConnection.mockResolvedValue(null);
    expect(await run("zendesk_sections", { connectionId })).toMatchObject({ status: 404 });
    expect(await run("zendesk_sections")).toMatchObject({ status: 400 });
    expect(mocks.loadZendeskClient).not.toHaveBeenCalled();

    mocks.getZendeskConnection.mockResolvedValue({ id: connectionId });
    mocks.loadZendeskClient.mockResolvedValue({ client: {} });
    mocks.discoverZendeskHelpCenter.mockResolvedValue(ok({ sections: [] }));
    expect(await run("zendesk_sections", { connectionId })).toEqual({
      status: 200,
      body: { result: { zendeskHelpCenter: { sections: [] } } },
    });
  });
});
