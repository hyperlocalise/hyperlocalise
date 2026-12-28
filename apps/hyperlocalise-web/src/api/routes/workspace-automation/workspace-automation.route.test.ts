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

import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const {
  enqueueAutomationCreatedActivityMock,
  enqueueAutomationDeletedActivityMock,
  enqueueAutomationStatusActivityMock,
  isAutumnBooleanFeatureEnabledMock,
  resolveApiAuthContextFromSessionMock,
  workspaceAutomationExecutionEnqueueMock,
} = vi.hoisted(() => ({
  enqueueAutomationCreatedActivityMock: vi.fn(),
  enqueueAutomationDeletedActivityMock: vi.fn(),
  enqueueAutomationStatusActivityMock: vi.fn(),
  isAutumnBooleanFeatureEnabledMock: vi.fn(async () => true),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  workspaceAutomationExecutionEnqueueMock: vi.fn(async () => ({ ids: ["workflow-run-1"] })),
}));

vi.mock("@/lib/activity-log/job-automation-events", () => ({
  enqueueAutomationCreatedActivity: enqueueAutomationCreatedActivityMock,
  enqueueAutomationDeletedActivity: enqueueAutomationDeletedActivityMock,
  enqueueAutomationRunStartedActivity: vi.fn(),
  enqueueAutomationStatusActivity: enqueueAutomationStatusActivityMock,
}));

vi.mock("@/lib/billing/autumn-boolean-feature-access", () => ({
  isAutumnBooleanFeatureEnabled: isAutumnBooleanFeatureEnabledMock,
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/workflows/adapters", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/workflows/adapters")>();
  return {
    ...actual,
    createWorkspaceAutomationExecutionQueue: vi.fn(() => ({
      enqueue: workspaceAutomationExecutionEnqueueMock,
    })),
  };
});

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  isAutumnBooleanFeatureEnabledMock.mockResolvedValue(true);
  await fixture.cleanup();
});

async function getOrganizationId(workosOrganizationId: string) {
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, workosOrganizationId))
    .limit(1);

  if (!organization) {
    throw new Error("expected test organization");
  }

  return organization.id;
}

async function seedProject(input: { organizationId: string; userId?: string }) {
  const projectId = `project-${crypto.randomUUID()}`;
  await db.insert(schema.projects).values({
    id: projectId,
    identifier: uniqueTestProjectIdentifier(),
    organizationId: input.organizationId,
    createdByUserId: input.userId ?? null,
    name: "Website",
  });

  return projectId;
}

async function seedGithubRepository(input: { organizationId: string }) {
  const numericSuffix = BigInt(`0x${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`)
    .toString()
    .slice(0, 12);
  const githubInstallationId = `7${numericSuffix}`;
  const githubRepositoryId = `6${numericSuffix}`;

  await db.insert(schema.githubInstallations).values({
    organizationId: input.organizationId,
    githubInstallationId,
    githubAppId: "123",
    accountLogin: "hyperlocalise",
    accountType: "Organization",
  });

  const [repository] = await db
    .insert(schema.githubInstallationRepositories)
    .values({
      organizationId: input.organizationId,
      githubInstallationId,
      githubRepositoryId,
      owner: "hyperlocalise",
      name: `web-${numericSuffix}`,
      fullName: `hyperlocalise/web-${numericSuffix}`,
      private: false,
      archived: false,
      defaultBranch: "main",
      enabled: true,
    })
    .returning();

  if (!repository) {
    throw new Error("failed to seed repository");
  }

  return repository;
}

describe("workspace automation routes", () => {
  it("answers what an automation costs, and not to another workspace", async () => {
    const identity = fixture.createWorkosIdentity();
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const [automation] = await db
      .insert(schema.workspaceAutomations)
      .values({ organizationId, name: "Check", instructions: "Check the copy." })
      .returning();
    const ask = (slug: string, askHeaders: typeof headers) =>
      client.api.orgs[":organizationSlug"].automations[":automationId"]["ai-cost"].$get(
        { param: { organizationSlug: slug, automationId: automation!.id } },
        { headers: askHeaders },
      );

    const response = await ask(organizationSlug, headers);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ runs: 0, runsPerMonth: null });

    const other = fixture.createWorkosIdentity();
    const otherResponse = await ask(
      other.organization.slug ?? "missing-slug",
      await fixture.authHeadersFor(other),
    );
    expect(otherResponse.status).toBe(404);
  });

  it("returns forbidden when the Automations plan feature is disabled", async () => {
    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(false);
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await client.api.orgs[":organizationSlug"].automations.$get(
      { param: { organizationSlug }, query: { status: "active", limit: "50", offset: "0" } },
      { headers },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: "feature_unavailable" });
  });

  it("blocks automation writes and runs when the Automations plan feature is disabled", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const createBody = {
      name: "Daily localization check",
      instructions: "Check localization health.",
      triggerConfig: { mode: "manual" as const },
      repositoryTarget: { kind: "none" as const },
      toolConfig: {},
    };

    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(false);
    const createDenied = await client.api.orgs[":organizationSlug"].automations.$post(
      { param: { organizationSlug }, json: createBody },
      { headers },
    );
    expect(createDenied.status).toBe(403);
    await expect(createDenied.json()).resolves.toMatchObject({ error: "feature_unavailable" });
    expect(enqueueAutomationCreatedActivityMock).not.toHaveBeenCalled();
    await expect(
      db
        .select({ id: schema.workspaceAutomations.id })
        .from(schema.workspaceAutomations)
        .where(eq(schema.workspaceAutomations.organizationId, organizationId)),
    ).resolves.toEqual([]);

    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(true);
    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      { param: { organizationSlug }, json: createBody },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as { automation: { id: string } };

    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(false);
    enqueueAutomationCreatedActivityMock.mockClear();
    const patchDenied = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch(
      {
        param: { organizationSlug, automationId: created.automation.id },
        json: { instructions: "Should not persist." },
      },
      { headers },
    );
    expect(patchDenied.status).toBe(403);
    await expect(patchDenied.json()).resolves.toMatchObject({ error: "feature_unavailable" });

    const deleteDenied = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$delete({ param: { organizationSlug, automationId: created.automation.id } }, { headers });
    expect(deleteDenied.status).toBe(403);
    await expect(deleteDenied.json()).resolves.toMatchObject({ error: "feature_unavailable" });
    expect(enqueueAutomationDeletedActivityMock).not.toHaveBeenCalled();

    const runDenied = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].runs.$post(
      {
        param: { organizationSlug, automationId: created.automation.id },
        json: {
          idempotencyKey: `manual:${created.automation.id}:denied`,
          inputSnapshot: { reason: "operator_test" },
        },
      },
      { headers },
    );
    expect(runDenied.status).toBe(403);
    await expect(runDenied.json()).resolves.toMatchObject({ error: "feature_unavailable" });
    expect(workspaceAutomationExecutionEnqueueMock).not.toHaveBeenCalled();

    const [row] = await db
      .select({
        status: schema.workspaceAutomations.status,
        instructions: schema.workspaceAutomations.instructions,
      })
      .from(schema.workspaceAutomations)
      .where(eq(schema.workspaceAutomations.id, created.automation.id))
      .limit(1);
    expect(row).toMatchObject({
      status: "active",
      instructions: "Check localization health.",
    });
  });

  it("records automation disable and enable transitions with the user actor", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Daily localization check",
          instructions: "Check localization health.",
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );
    const created = (await createdResponse.json()) as { automation: { id: string } };

    for (const status of ["paused", "active"] as const) {
      const response = await client.api.orgs[":organizationSlug"].automations[
        ":automationId"
      ].$patch(
        {
          param: { organizationSlug, automationId: created.automation.id },
          json: { status },
        },
        { headers },
      );
      expect(response.status).toBe(200);
    }

    expect(enqueueAutomationStatusActivityMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        actorCredentialId: null,
        actorKind: "user",
        actorUserId: expect.any(String),
        automationId: created.automation.id,
        name: "Daily localization check",
        status: "paused",
      }),
    );
    expect(enqueueAutomationCreatedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        automationId: created.automation.id,
        name: "Daily localization check",
        status: "active",
      }),
    );
    expect(enqueueAutomationStatusActivityMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        actorKind: "user",
        automationId: created.automation.id,
        name: "Daily localization check",
        status: "active",
      }),
    );
  });

  it("creates, reads, updates, lists, and archives automations for an operator", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Repository translation check",
          instructions: "Check localization health for the repository.",
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );

    expect(createdResponse.status).toBe(201);
    const createdBody = (await createdResponse.json()) as {
      automation: { id: string; name: string; configVersion: number };
      recentRuns: unknown[];
    };
    expect(createdBody.automation).toMatchObject({
      name: "Repository translation check",
      model: "openai/gpt-6-luna",
      configVersion: 1,
    });
    expect(createdBody.recentRuns).toEqual([]);

    const listedResponse = await client.api.orgs[":organizationSlug"].automations.$get(
      { param: { organizationSlug }, query: { status: "active", limit: "50", offset: "0" } },
      { headers },
    );
    expect(listedResponse.status).toBe(200);
    await expect(listedResponse.json()).resolves.toMatchObject({
      automations: [
        {
          id: createdBody.automation.id,
          authorName: identity.user.email,
        },
      ],
    });

    const updatedResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch(
      {
        param: { organizationSlug, automationId: createdBody.automation.id },
        json: { instructions: "Run the updated repository translation checks." },
      },
      { headers },
    );
    expect(updatedResponse.status).toBe(200);
    await expect(updatedResponse.json()).resolves.toMatchObject({
      automation: {
        id: createdBody.automation.id,
        configVersion: 2,
        instructions: "Run the updated repository translation checks.",
      },
      recentRuns: [],
    });

    // Edits made on the first version are refused, and nothing of them is stored.
    const staleResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch(
      {
        param: { organizationSlug, automationId: createdBody.automation.id },
        json: { name: "Stale", instructions: "Stale instructions.", expectedConfigVersion: 1 },
      },
      { headers },
    );
    expect(staleResponse.status).toBe(409);
    await expect(staleResponse.json()).resolves.toMatchObject({ error: "version_conflict" });

    const currentResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch(
      {
        param: { organizationSlug, automationId: createdBody.automation.id },
        json: { name: "Repository translation check", expectedConfigVersion: 2 },
      },
      { headers },
    );
    expect(currentResponse.status).toBe(200);
    await expect(currentResponse.json()).resolves.toMatchObject({
      automation: {
        name: "Repository translation check",
        instructions: "Run the updated repository translation checks.",
        configVersion: 2,
      },
    });

    const readResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$get(
      { param: { organizationSlug, automationId: createdBody.automation.id }, query: {} },
      { headers },
    );
    expect(readResponse.status).toBe(200);
    await expect(readResponse.json()).resolves.toMatchObject({
      automation: { id: createdBody.automation.id },
      recentRuns: [],
    });

    const deletedResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$delete(
      { param: { organizationSlug, automationId: createdBody.automation.id } },
      { headers },
    );
    expect(deletedResponse.status).toBe(204);
    await expect(deletedResponse.text()).resolves.toBe("");
    expect(enqueueAutomationCreatedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        automationId: createdBody.automation.id,
        name: "Repository translation check",
        status: "active",
      }),
    );
    expect(enqueueAutomationDeletedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        automationId: createdBody.automation.id,
        name: "Repository translation check",
      }),
    );
  });

  it("creates and updates the selected automation model without versioning config", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Modelled automation",
          instructions: "Use the selected model.",
          model: "anthropic/claude-sonnet-5",
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );

    expect(createdResponse.status).toBe(201);
    const createdBody = (await createdResponse.json()) as {
      automation: { id: string; model: string; configVersion: number };
    };
    expect(createdBody.automation).toMatchObject({
      model: "anthropic/claude-sonnet-5",
      instructions: "Use the selected model.",
      configVersion: 1,
    });

    const updatedResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch(
      {
        param: { organizationSlug, automationId: createdBody.automation.id },
        json: { model: "openai/gpt-5.6-sol" },
      },
      { headers },
    );
    expect(updatedResponse.status).toBe(200);
    await expect(updatedResponse.json()).resolves.toMatchObject({
      automation: {
        id: createdBody.automation.id,
        model: "openai/gpt-5.6-sol",
        instructions: "Use the selected model.",
        triggerConfig: { mode: "manual" },
        configVersion: 1,
      },
    });

    const invalidResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Invalid model",
          instructions: "Reject unknown models.",
          model: "openai/gpt-4o" as never,
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );
    expect(invalidResponse.status).toBe(400);
  });

  it("lets an operator reassign the automation owner without versioning config", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const manager = fixture.createWorkosIdentityForOrganization(
      admin.organization,
      "localization_manager",
    );
    await fixture.authHeadersFor(manager);
    const managerUserId = await fixture.getLocalUserId(manager.user.workosUserId);
    const headers = await fixture.authHeadersFor(admin);
    const organizationSlug = admin.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Owned automation",
          instructions: "Keep the same config when the owner changes.",
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const createdBody = (await createdResponse.json()) as {
      automation: { id: string; authorUserId: string | null; configVersion: number };
    };

    const updatedResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch(
      {
        param: { organizationSlug, automationId: createdBody.automation.id },
        json: { authorUserId: managerUserId },
      },
      { headers },
    );
    expect(updatedResponse.status).toBe(200);
    await expect(updatedResponse.json()).resolves.toMatchObject({
      automation: {
        id: createdBody.automation.id,
        authorUserId: managerUserId,
        authorName: manager.user.email,
        instructions: "Keep the same config when the owner changes.",
        configVersion: 1,
      },
    });
  });

  it("rejects an owner who cannot operate the workspace", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const developer = fixture.createWorkosIdentityForOrganization(admin.organization, "developer");
    await fixture.authHeadersFor(developer);
    const developerUserId = await fixture.getLocalUserId(developer.user.workosUserId);
    const headers = await fixture.authHeadersFor(admin);
    const organizationSlug = admin.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Owned automation",
          instructions: "Keep the current owner.",
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const createdBody = (await createdResponse.json()) as { automation: { id: string } };

    const updatedResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$patch(
      {
        param: { organizationSlug, automationId: createdBody.automation.id },
        json: { authorUserId: developerUserId },
      },
      { headers },
    );
    expect(updatedResponse.status).toBe(400);
    await expect(updatedResponse.json()).resolves.toMatchObject({
      error: "author_not_found",
    });
  });

  it("denies automation management for non-operators", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    const headers = await fixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"].automations.$get(
      {
        param: { organizationSlug: identity.organization.slug ?? "missing-slug" },
        query: { limit: "50", offset: "0" },
      },
      { headers },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: "forbidden" });
  });

  it("returns stable errors for invalid payloads and missing automations", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const invalidResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "",
          instructions: "",
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );

    expect(invalidResponse.status).toBe(400);
    await expect(invalidResponse.json()).resolves.toMatchObject({
      error: "invalid_workspace_automation_payload",
    });

    const missingResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].$get(
      { param: { organizationSlug, automationId: crypto.randomUUID() }, query: {} },
      { headers },
    );

    expect(missingResponse.status).toBe(404);
    await expect(missingResponse.json()).resolves.toMatchObject({
      error: "workspace_automation_not_found",
    });
  });

  it("returns stable errors for invalid automation list query params", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const listResponse = await client.api.orgs[":organizationSlug"].automations.$get(
      {
        param: { organizationSlug },
        query: { status: "invalid_value", limit: "50", offset: "0" } as never,
      },
      { headers },
    );

    expect(listResponse.status).toBe(400);
    await expect(listResponse.json()).resolves.toMatchObject({
      error: "invalid_query_params",
    });

    const runsResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].runs.$get(
      {
        param: { organizationSlug, automationId: crypto.randomUUID() },
        query: { limit: "invalid", offset: "0" },
      },
      { headers },
    );

    expect(runsResponse.status).toBe(400);
    await expect(runsResponse.json()).resolves.toMatchObject({
      error: "invalid_query_params",
    });
  });

  it("lists automations filtered by projectId", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const projectId = await seedProject({ organizationId });
    const otherProjectId = await seedProject({ organizationId });

    const matchingResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Website automation",
          instructions: "Run for the website project.",
          projectId,
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );
    expect(matchingResponse.status).toBe(201);
    const matchingBody = (await matchingResponse.json()) as { automation: { id: string } };

    const otherResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Mobile automation",
          instructions: "Run for the mobile project.",
          projectId: otherProjectId,
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {},
        },
      },
      { headers },
    );
    expect(otherResponse.status).toBe(201);

    const listedResponse = await client.api.orgs[":organizationSlug"].automations.$get(
      {
        param: { organizationSlug },
        query: { projectId, limit: "50", offset: "0" },
      },
      { headers },
    );
    expect(listedResponse.status).toBe(200);
    const listedBody = (await listedResponse.json()) as {
      automations: Array<{ id: string; name: string }>;
    };
    expect(listedBody.automations.map((automation) => automation.id)).toEqual([
      matchingBody.automation.id,
    ]);
    expect(listedBody.automations[0]?.name).toBe("Website automation");
  });

  it("returns stable errors for invalid tool and trigger configuration", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const projectId = await seedProject({ organizationId });

    const response = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug: identity.organization.slug ?? "missing-slug" },
        json: {
          name: "Broken GitHub automation",
          instructions: "Run GitHub automation.",
          projectId,
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {
            github: {
              enabled: true,
              mode: "sync",
              pushSource: true,
              pullTranslations: false,
              validation: false,
            },
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "github_repository_target_required",
    });
  });

  it("rejects manual runs without enabled workflow tools", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const projectId = await seedProject({ organizationId });
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Manual repository automation",
          instructions: "Run manual automation.",
          projectId,
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: {
            github: {
              enabled: false,
              mode: "sync",
              pushSource: false,
              pullTranslations: false,
              validation: false,
            },
          },
        },
      },
      { headers },
    );
    const created = (await createdResponse.json()) as { automation: { id: string } };

    const runPayload = {
      idempotencyKey: `manual:${created.automation.id}:test-run`,
      inputSnapshot: { reason: "operator_test" },
    };
    const firstRunResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].runs.$post(
      {
        param: { organizationSlug, automationId: created.automation.id },
        json: runPayload,
      },
      { headers },
    );

    expect(firstRunResponse.status).toBe(400);
    await expect(firstRunResponse.json()).resolves.toMatchObject({
      error: "manual_run_not_supported",
    });
  });

  it("creates idempotent queued manual runs and returns recent run metadata", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const projectId = await seedProject({ organizationId });
    const repository = await seedGithubRepository({ organizationId });
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Manual repository automation",
          instructions: "Run manual automation.",
          projectId,
          triggerConfig: { mode: "manual" },
          repositoryTarget: {
            kind: "github",
            githubInstallationRepositoryId: repository.id,
          },
          toolConfig: {
            github: {
              enabled: true,
              mode: "sync",
              pushSource: true,
              pullTranslations: false,
              validation: false,
            },
          },
        },
      },
      { headers },
    );
    const created = (await createdResponse.json()) as { automation: { id: string } };

    const runPayload = {
      idempotencyKey: `manual:${created.automation.id}:test-run`,
      inputSnapshot: { reason: "operator_test" },
    };
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const firstRunResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].runs.$post(
      {
        param: { organizationSlug, automationId: created.automation.id },
        json: runPayload,
      },
      { headers },
    );
    const secondRunResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].runs.$post(
      {
        param: { organizationSlug, automationId: created.automation.id },
        json: runPayload,
      },
      { headers },
    );

    expect(firstRunResponse.status).toBe(202);
    expect(secondRunResponse.status).toBe(202);
    const firstRun = (await firstRunResponse.json()) as {
      automationRun: {
        id: string;
        status: string;
        idempotencyKey: string;
        outputSummary: { orchestratorEnqueuedAt?: string };
      };
      dispatch: { outcome: string; inserted: boolean };
    };
    const secondRun = (await secondRunResponse.json()) as {
      automationRun: { id: string; status: string; idempotencyKey: string };
      dispatch: { outcome: string; inserted: boolean };
    };
    expect(firstRun.dispatch).toMatchObject({ outcome: "enqueued", inserted: true });
    expect(secondRun.dispatch).toMatchObject({ outcome: "enqueued", inserted: false });
    expect(trackSpy).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith(PRODUCT_USAGE_ANALYTICS_EVENTS.automationRunStarted, {
      status: "queued",
      source: "manual",
    });
    trackSpy.mockRestore();
    expect(firstRun.automationRun.outputSummary.orchestratorEnqueuedAt).toBeTruthy();
    expect(workspaceAutomationExecutionEnqueueMock).toHaveBeenCalledTimes(1);
    expect(secondRun.automationRun).toMatchObject({
      id: firstRun.automationRun.id,
      status: "queued",
      idempotencyKey: firstRun.automationRun.idempotencyKey,
    });

    const runsResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].runs.$get(
      {
        param: { organizationSlug, automationId: created.automation.id },
        query: { limit: "25", offset: "0" },
      },
      { headers },
    );
    expect(runsResponse.status).toBe(200);
    await expect(runsResponse.json()).resolves.toMatchObject({
      automationRuns: [{ id: firstRun.automationRun.id, triggerSource: "manual" }],
    });
  });

  it("queues on-demand runs for scheduled automations", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const projectId = await seedProject({ organizationId });
    const repository = await seedGithubRepository({ organizationId });
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"].automations.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Scheduled repository automation",
          instructions: "Run scheduled automation.",
          projectId,
          triggerConfig: {
            mode: "scheduled",
            schedule: {
              cadence: "daily",
              hourUtc: 8,
              timezone: "UTC",
            },
          },
          repositoryTarget: {
            kind: "github",
            githubInstallationRepositoryId: repository.id,
          },
          toolConfig: {
            github: {
              enabled: true,
              mode: "sync",
              pushSource: true,
              pullTranslations: false,
              validation: false,
            },
          },
        },
      },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as { automation: { id: string } };

    const runResponse = await client.api.orgs[":organizationSlug"].automations[
      ":automationId"
    ].runs.$post(
      {
        param: { organizationSlug, automationId: created.automation.id },
        json: {
          idempotencyKey: `manual:${created.automation.id}:scheduled-run`,
        },
      },
      { headers },
    );

    expect(runResponse.status).toBe(202);
    await expect(runResponse.json()).resolves.toMatchObject({
      dispatch: { outcome: "enqueued", inserted: true },
      automationRun: { triggerSource: "manual" },
    });
  });
});
