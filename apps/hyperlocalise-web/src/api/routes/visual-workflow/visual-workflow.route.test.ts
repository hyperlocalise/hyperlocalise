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
  enqueueVisualWorkflowCreatedActivityMock,
  enqueueVisualWorkflowDeletedActivityMock,
  enqueueVisualWorkflowPublishedActivityMock,
  enqueueVisualWorkflowStatusActivityMock,
  resolveApiAuthContextFromSessionMock,
  visualWorkflowExecutionEnqueueMock,
  isAutumnBooleanFeatureEnabledMock,
} = vi.hoisted(() => ({
  enqueueVisualWorkflowCreatedActivityMock: vi.fn(),
  enqueueVisualWorkflowDeletedActivityMock: vi.fn(),
  enqueueVisualWorkflowPublishedActivityMock: vi.fn(),
  enqueueVisualWorkflowStatusActivityMock: vi.fn(),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  visualWorkflowExecutionEnqueueMock: vi.fn(async () => ({ ids: ["visual-workflow-run-1"] })),
  isAutumnBooleanFeatureEnabledMock: vi.fn(async () => true),
}));

vi.mock("@/lib/activity-log/visual-workflow-events", () => ({
  enqueueVisualWorkflowCreatedActivity: enqueueVisualWorkflowCreatedActivityMock,
  enqueueVisualWorkflowDeletedActivity: enqueueVisualWorkflowDeletedActivityMock,
  enqueueVisualWorkflowPublishedActivity: enqueueVisualWorkflowPublishedActivityMock,
  enqueueVisualWorkflowRunStartedActivity: vi.fn(),
  enqueueVisualWorkflowStatusActivity: enqueueVisualWorkflowStatusActivityMock,
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/billing/autumn-boolean-feature-access", () => ({
  isAutumnBooleanFeatureEnabled: isAutumnBooleanFeatureEnabledMock,
}));

vi.mock("@/workflows/adapters", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/workflows/adapters")>();
  return {
    ...actual,
    createVisualWorkflowExecutionQueue: vi.fn(() => ({
      enqueue: visualWorkflowExecutionEnqueueMock,
    })),
  };
});

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { buildVisualWorkflowManualIdempotencyKey } from "@/lib/visual-workflows/dispatch/idempotency";
import { getVisualWorkflowTestSetup } from "@/lib/visual-workflows/visual-workflow-test-setup";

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

describe("visual workflow routes", () => {
  it("round-trips execution and data edges through persistence", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const definition = {
      schemaVersion: 3 as const,
      name: "Persisted edge kinds",
      nodes: [
        {
          id: "trigger",
          type: "trigger.manual" as const,
          config: { kind: "trigger.manual" as const },
        },
        {
          id: "set",
          type: "logic.set" as const,
          config: { kind: "logic.set" as const, assignments: [] },
        },
      ],
      edges: [
        {
          id: "execution",
          kind: "execution" as const,
          source: "trigger",
          target: "set",
          sourcePortId: "success",
          targetPortId: "input",
        },
        {
          id: "data",
          kind: "data" as const,
          source: "trigger",
          target: "set",
          sourcePortId: "triggeredAt",
          targetPortId: "value",
        },
      ],
      editor: {
        positions: {
          trigger: { x: 0, y: 0 },
          set: { x: 240, y: 0 },
        },
      },
    };

    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      {
        param: { organizationSlug },
        json: { name: definition.name, definition },
      },
      { headers },
    );

    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as {
      visualWorkflow: { id: string };
    };

    const readResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$get(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
      },
      { headers },
    );

    expect(readResponse.status).toBe(200);
    await expect(readResponse.json()).resolves.toMatchObject({
      visualWorkflow: {
        definition: {
          schemaVersion: 3,
          edges: definition.edges,
        },
      },
    });
  });

  it("saves a draft's test setup encrypted, without entries for steps the draft lacks", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const definition = {
      schemaVersion: 3 as const,
      name: "Test setup",
      nodes: [
        {
          id: "trigger",
          type: "trigger.manual" as const,
          config: { kind: "trigger.manual" as const },
        },
      ],
      edges: [],
      editor: { positions: { trigger: { x: 0, y: 0 } } },
    };
    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      { param: { organizationSlug }, json: { name: definition.name, definition } },
      { headers },
    );
    const created = (await createdResponse.json()) as { visualWorkflow: { id: string } };
    const visualWorkflowId = created.visualWorkflow.id;

    const updatedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$patch(
      {
        param: { organizationSlug, visualWorkflowId },
        json: {
          expectedRevision: 1,
          definition,
          testSetup: {
            data: { trigger: { secretName: "Ada" }, gone: { status: 200 } },
            realNodeIds: ["gone"],
            failures: { gone: { code: "timeout" } },
          },
        },
      },
      { headers },
    );
    expect(updatedResponse.status).toBe(200);

    await expect(getVisualWorkflowTestSetup({ organizationId, visualWorkflowId })).resolves.toEqual(
      { data: { trigger: { secretName: "Ada" } }, realNodeIds: [], failures: {} },
    );
    const [row] = await db
      .select({ encryptedTestSetup: schema.visualWorkflows.encryptedTestSetup })
      .from(schema.visualWorkflows)
      .where(eq(schema.visualWorkflows.id, visualWorkflowId));
    // Match the JSON string value, not a random base64 substring in authTag/ciphertext.
    expect(JSON.stringify(row?.encryptedTestSetup)).not.toContain('"Ada"');

    // A save from an out-of-date draft changes neither the draft nor its test setup.
    const staleResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$patch(
      {
        param: { organizationSlug, visualWorkflowId },
        json: {
          expectedRevision: 1,
          definition,
          testSetup: { data: { trigger: { secretName: "Stale" } }, realNodeIds: [], failures: {} },
        },
      },
      { headers },
    );
    expect(staleResponse.status).toBe(409);
    await expect(getVisualWorkflowTestSetup({ organizationId, visualWorkflowId })).resolves.toEqual(
      { data: { trigger: { secretName: "Ada" } }, realNodeIds: [], failures: {} },
    );

    const refusedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$patch(
      {
        param: { organizationSlug, visualWorkflowId },
        json: { expectedRevision: 2, testSetup: { live: true } as never },
      },
      { headers },
    );
    expect(refusedResponse.status).toBe(400);
  });

  it("keeps the version when a save changes nothing", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    // The database stores the shorter key first, so the positions come back in another order.
    const definition = {
      schemaVersion: 3 as const,
      name: "Unchanged",
      nodes: [
        {
          id: "trigger",
          type: "trigger.manual" as const,
          config: { kind: "trigger.manual" as const },
        },
        {
          id: "set",
          type: "logic.set" as const,
          config: { kind: "logic.set" as const, assignments: [{ key: "note", value: "one" }] },
        },
      ],
      edges: [],
      editor: { positions: { trigger: { x: 0, y: 0 }, set: { x: 320, y: 0 } } },
    };
    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      { param: { organizationSlug }, json: { name: definition.name, definition } },
      { headers },
    );
    const created = (await createdResponse.json()) as { visualWorkflow: { id: string } };

    async function save(expectedRevision: number, saved: typeof definition) {
      const response = await client.api.orgs[":organizationSlug"]["visual-workflows"][
        ":visualWorkflowId"
      ].$patch(
        {
          param: { organizationSlug, visualWorkflowId: created.visualWorkflow.id },
          json: { expectedRevision, definition: saved },
        },
        { headers },
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { visualWorkflow: { definitionVersion: number } };
      return body.visualWorkflow.definitionVersion;
    }

    expect(await save(1, definition)).toBe(1);
    const moved = {
      ...definition,
      editor: { positions: { trigger: { x: 0, y: 0 }, set: { x: 640, y: 0 } } },
    };
    expect(await save(2, moved)).toBe(2);
  });

  it("creates, reads, updates, and lists visual workflows for an operator", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);

    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      {
        param: { organizationSlug },
        json: { name: "Lead ping" },
      },
      { headers },
    );

    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as {
      visualWorkflow: { id: string; name: string; status: string };
    };
    expect(created.visualWorkflow.name).toBe("Lead ping");
    expect(created.visualWorkflow.status).toBe("draft");
    expect(enqueueVisualWorkflowCreatedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        name: "Lead ping",
        visualWorkflowId: created.visualWorkflow.id,
      }),
    );

    const listedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$get(
      {
        param: { organizationSlug },
        query: { limit: "50", offset: "0" },
      },
      { headers },
    );
    expect(listedResponse.status).toBe(200);
    const listed = (await listedResponse.json()) as {
      visualWorkflows: Array<{ id: string }>;
    };
    expect(listed.visualWorkflows.some((row) => row.id === created.visualWorkflow.id)).toBe(true);

    const readResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$get(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
      },
      { headers },
    );
    expect(readResponse.status).toBe(200);

    const updatedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$patch(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        json: { name: "Lead ping v2", expectedRevision: 1 },
      },
      { headers },
    );
    expect(updatedResponse.status).toBe(200);
    const updated = (await updatedResponse.json()) as {
      visualWorkflow: { name: string };
    };
    expect(updated.visualWorkflow.name).toBe("Lead ping v2");

    const deletedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$delete(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
      },
      { headers },
    );
    expect(deletedResponse.status).toBe(204);
    expect(enqueueVisualWorkflowDeletedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        name: "Lead ping v2",
        visualWorkflowId: created.visualWorkflow.id,
      }),
    );

    const listedAfterDelete = await client.api.orgs[":organizationSlug"]["visual-workflows"].$get(
      {
        param: { organizationSlug },
        query: { limit: "50", offset: "0" },
      },
      { headers },
    );
    expect(listedAfterDelete.status).toBe(200);
    const listedAfter = (await listedAfterDelete.json()) as {
      visualWorkflows: Array<{ id: string }>;
    };
    expect(listedAfter.visualWorkflows.some((row) => row.id === created.visualWorkflow.id)).toBe(
      false,
    );

    const openedAfterDelete = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$get(
      { param: { organizationSlug, visualWorkflowId: created.visualWorkflow.id } },
      { headers },
    );
    expect(openedAfterDelete.status).toBe(404);

    const rows = await db
      .select()
      .from(schema.visualWorkflows)
      .where(eq(schema.visualWorkflows.organizationId, organizationId));
    const deletedRow = rows.find((row) => row.id === created.visualWorkflow.id);
    expect(deletedRow?.status).toBe("archived");
  });

  it("returns not found when deleting a missing visual workflow", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$delete(
      {
        param: {
          organizationSlug,
          visualWorkflowId: crypto.randomUUID(),
        },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "visual_workflow_not_found",
    });
  });

  it("rejects updates that would resurrect an archived visual workflow", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const organizationId = await getOrganizationId(identity.organization.workosOrganizationId);
    const scheduledDefinition = {
      schemaVersion: 3 as const,
      name: "Delete then revive",
      nodes: [
        {
          id: "t1",
          type: "trigger.scheduled" as const,
          config: {
            kind: "trigger.scheduled" as const,
            schedule: { cadence: "daily" as const, hourUtc: 9, timezone: "UTC" },
          },
        },
      ],
      edges: [] as [],
      editor: { positions: { t1: { x: 0, y: 0 } } },
    };

    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      {
        param: { organizationSlug },
        json: {
          name: "Delete then revive",
          definition: scheduledDefinition,
        },
      },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as {
      visualWorkflow: { id: string; status: string; triggerFingerprint: string | null };
    };
    expect(created.visualWorkflow.status).toBe("draft");

    const publishedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].publish.$post(
      {
        param: { organizationSlug, visualWorkflowId: created.visualWorkflow.id },
        json: { expectedRevision: 1 },
      },
      { headers },
    );
    expect(publishedResponse.status).toBe(200);
    const published = (await publishedResponse.json()) as {
      visualWorkflow: { status: string; triggerFingerprint: string | null };
    };
    expect(published.visualWorkflow.status).toBe("active");
    expect(published.visualWorkflow.triggerFingerprint).toBeTruthy();
    expect(enqueueVisualWorkflowPublishedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        name: "Delete then revive",
        visualWorkflowId: created.visualWorkflow.id,
      }),
    );

    const pausedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$patch(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        json: { expectedRevision: 2, status: "paused" },
      },
      { headers },
    );
    expect(pausedResponse.status).toBe(200);
    expect(enqueueVisualWorkflowStatusActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        status: "paused",
        visualWorkflowId: created.visualWorkflow.id,
      }),
    );

    const deletedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$delete(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
      },
      { headers },
    );
    expect(deletedResponse.status).toBe(204);

    const resurrectResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].$patch(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        json: {
          expectedRevision: 1,
          status: "active",
          name: "Still gone",
          definition: { ...scheduledDefinition, name: "Still gone" },
        },
      },
      { headers },
    );
    expect(resurrectResponse.status).toBe(404);
    await expect(resurrectResponse.json()).resolves.toMatchObject({
      error: "visual_workflow_not_found",
    });

    const [row] = await db
      .select()
      .from(schema.visualWorkflows)
      .where(eq(schema.visualWorkflows.id, created.visualWorkflow.id))
      .limit(1);
    expect(row?.organizationId).toBe(organizationId);
    expect(row?.status).toBe("archived");
    expect(row?.triggerFingerprint).toBeNull();
    expect(row?.nextRunAt).toBeNull();
  });

  it("saves a draft whose setting holds a reference a run cannot read, and refuses to publish it", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      {
        param: { organizationSlug },
        json: {
          name: "Short loop item",
          definition: {
            schemaVersion: 3 as const,
            name: "Short loop item",
            nodes: [
              {
                id: "t1",
                type: "trigger.manual" as const,
                config: { kind: "trigger.manual" as const },
              },
              {
                id: "slack",
                type: "action.notify_slack" as const,
                config: {
                  kind: "action.notify_slack" as const,
                  channelId: "C123",
                  message: "Review {{ item.path }}",
                },
              },
            ],
            edges: [
              {
                id: "t1-slack",
                kind: "execution" as const,
                source: "t1",
                target: "slack",
                sourcePortId: "success",
                targetPortId: "input",
              },
            ],
            editor: { positions: { t1: { x: 0, y: 0 }, slack: { x: 300, y: 0 } } },
          },
        },
      },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as { visualWorkflow: { id: string } };

    const publishedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].publish.$post(
      {
        param: { organizationSlug, visualWorkflowId: created.visualWorkflow.id },
        json: { expectedRevision: 1 },
      },
      { headers },
    );

    expect(publishedResponse.status).toBe(400);
    expect(JSON.stringify(await publishedResponse.json())).toContain(
      '"field":"message","reason":"unreadable_reference"',
    );
    expect(enqueueVisualWorkflowPublishedActivityMock).not.toHaveBeenCalled();
  });

  it("returns forbidden when the Automation Workflow entitlement is disabled", async () => {
    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(false);
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await client.api.orgs[":organizationSlug"]["visual-workflows"].$get(
      {
        param: { organizationSlug },
        query: { limit: "50", offset: "0" },
      },
      { headers },
    );

    expect(response.status).toBe(403);
  });

  it("dispatches idempotent manual runs and returns run listings", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      {
        param: { organizationSlug },
        json: {
          name: "Manual run workflow",
          definition: {
            schemaVersion: 3,
            name: "Manual run workflow",
            nodes: [
              {
                id: "t1",
                type: "trigger.scheduled",
                config: {
                  kind: "trigger.scheduled",
                  schedule: { cadence: "daily", hourUtc: 9, timezone: "UTC" },
                },
              },
            ],
            edges: [],
            editor: { positions: { t1: { x: 0, y: 0 } } },
          },
        },
      },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as {
      visualWorkflow: { id: string; definitionVersion: number };
    };

    const publishedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].publish.$post(
      {
        param: { organizationSlug, visualWorkflowId: created.visualWorkflow.id },
        json: { expectedRevision: 1 },
      },
      { headers },
    );
    expect(publishedResponse.status).toBe(200);

    const runPayload = {
      idempotencyKey: `manual:${created.visualWorkflow.id}:coverage`,
      inputSnapshot: { reason: "operator_test" },
    };
    const expectedIdempotencyKey = buildVisualWorkflowManualIdempotencyKey({
      visualWorkflowId: created.visualWorkflow.id,
      definitionVersion: created.visualWorkflow.definitionVersion,
      idempotencyKey: runPayload.idempotencyKey,
    });

    const firstRunResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].runs.$post(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        json: runPayload,
      },
      { headers },
    );
    expect(firstRunResponse.status).toBe(202);
    const firstRun = (await firstRunResponse.json()) as {
      run: { id: string; status: string; idempotencyKey: string };
      dispatch: { runId: string; enqueued: boolean };
    };
    expect(firstRun.dispatch).toEqual({
      runId: firstRun.run.id,
      enqueued: true,
    });
    expect(firstRun.run).toMatchObject({
      status: "queued",
      idempotencyKey: expectedIdempotencyKey,
    });
    expect(visualWorkflowExecutionEnqueueMock).toHaveBeenCalledWith({
      visualWorkflowRunId: firstRun.run.id,
      visualWorkflowId: created.visualWorkflow.id,
      organizationId: expect.any(String),
    });

    const secondRunResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].runs.$post(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        json: runPayload,
      },
      { headers },
    );
    expect(secondRunResponse.status).toBe(202);
    const secondRun = (await secondRunResponse.json()) as {
      run: { id: string };
      dispatch: { runId: string; enqueued: boolean };
    };
    expect(secondRun.run.id).toBe(firstRun.run.id);
    expect(secondRun.dispatch).toEqual({
      runId: firstRun.run.id,
      enqueued: false,
    });
    expect(visualWorkflowExecutionEnqueueMock).toHaveBeenCalledTimes(1);

    const listedResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].runs.$get(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        query: { limit: "20", offset: "0" },
      },
      { headers },
    );
    expect(listedResponse.status).toBe(200);
    const listed = (await listedResponse.json()) as { runs: Array<{ id: string }> };
    expect(listed.runs.map((run) => run.id)).toEqual([firstRun.run.id]);

    const readResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].runs[":runId"].$get(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
          runId: firstRun.run.id,
        },
      },
      { headers },
    );
    expect(readResponse.status).toBe(200);
    const read = (await readResponse.json()) as {
      run: { id: string; nodeRuns?: Array<{ nodeId: string }> };
    };
    expect(read.run.id).toBe(firstRun.run.id);
    expect(Array.isArray(read.run.nodeRuns)).toBe(true);
  });

  it("validates run payloads and returns not found for missing workflows", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const missingWorkflowId = crypto.randomUUID();

    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      {
        param: { organizationSlug },
        json: { name: "Validation workflow" },
      },
      { headers },
    );
    const created = (await createdResponse.json()) as { visualWorkflow: { id: string } };

    const invalidPayloadResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].runs.$post(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        json: { idempotencyKey: "" },
      },
      { headers },
    );
    expect(invalidPayloadResponse.status).toBe(400);
    await expect(invalidPayloadResponse.json()).resolves.toMatchObject({
      error: "invalid_visual_workflow_run_payload",
    });

    const missingWorkflowResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].runs.$post(
      {
        param: {
          organizationSlug,
          visualWorkflowId: missingWorkflowId,
        },
        json: { idempotencyKey: "missing-workflow-run" },
      },
      { headers },
    );
    expect(missingWorkflowResponse.status).toBe(404);
    await expect(missingWorkflowResponse.json()).resolves.toMatchObject({
      error: "visual_workflow_not_found",
    });

    const missingRunResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ].runs[":runId"].$get(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
          runId: crypto.randomUUID(),
        },
      },
      { headers },
    );
    expect(missingRunResponse.status).toBe(404);
    await expect(missingRunResponse.json()).resolves.toMatchObject({
      error: "visual_workflow_run_not_found",
    });
  });

  it("returns a resource-keyed webhook URL for a saved workflow", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const createdResponse = await client.api.orgs[":organizationSlug"]["visual-workflows"].$post(
      {
        param: { organizationSlug },
        json: { name: "Inbound webhook" },
      },
      { headers },
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as { visualWorkflow: { id: string } };

    const response = await client.api.orgs[":organizationSlug"]["visual-workflows"][
      ":visualWorkflowId"
    ]["webhook-url"].$get(
      {
        param: {
          organizationSlug,
          visualWorkflowId: created.visualWorkflow.id,
        },
        query: { tokenVersion: "1" },
      },
      { headers },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      webhookUrl: {
        url: expect.stringContaining(`/api/webhooks/visual-workflows/${created.visualWorkflow.id}`),
      },
    });
  });
});
