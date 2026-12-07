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

const { resolveApiAuthContextFromSessionMock, isAutumnBooleanFeatureEnabledMock } = vi.hoisted(
  () => ({
    resolveApiAuthContextFromSessionMock: vi.fn(
      (options) =>
        globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
        globalThis.__testApiAuthContext ??
        null,
    ),
    isAutumnBooleanFeatureEnabledMock: vi.fn(async () => true),
  }),
);

vi.mock("@/lib/activity-log/visual-workflow-events", () => ({
  enqueueVisualWorkflowCreatedActivity: vi.fn(),
  enqueueVisualWorkflowDeletedActivity: vi.fn(),
  enqueueVisualWorkflowPublishedActivity: vi.fn(),
  enqueueVisualWorkflowRunStartedActivity: vi.fn(),
  enqueueVisualWorkflowStatusActivity: vi.fn(),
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

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import {
  insertSourceVersion,
  seedSourceBatchProject,
} from "@/lib/visual-workflows/dispatch/source-batch.fixture";
import { createVisualWorkflow } from "@/lib/visual-workflows/visual-workflows";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();
const batchesClient = client.api.orgs[":organizationSlug"]["visual-workflow-batches"];

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  isAutumnBooleanFeatureEnabledMock.mockResolvedValue(true);
  await fixture.cleanup();
});

async function seedScope(role: "admin" | "member" = "admin") {
  const identity = fixture.createWorkosIdentityWithRole(role);
  const headers = await fixture.authHeadersFor(identity);
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(
      eq(schema.organizations.workosOrganizationId, identity.organization.workosOrganizationId),
    )
    .limit(1);
  if (!organization) {
    throw new Error("expected test organization");
  }
  const projectId = await seedSourceBatchProject({ organizationId: organization.id });
  return {
    headers,
    organizationSlug: identity.organization.slug ?? "missing-slug",
    organizationId: organization.id,
    projectId,
  };
}

describe("visual workflow batch routes", () => {
  it("lists a project's recent batches, newest first", async () => {
    const scope = await seedScope();
    const now = Date.now();
    const syncId = `sync-${randomUUID()}`;
    for (const path of ["locales/en/app.json", "locales/en/checkout.json"]) {
      await insertSourceVersion({
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        path,
        workflowRunId: syncId,
        uploadSurface: "content_sync",
        commitSha: "abc123",
        createdAt: new Date(now - 60_000),
      });
    }
    const alone = await insertSourceVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      path: "alone.json",
      uploadSurface: "files_page",
      createdAt: new Date(now - 5_000),
    });

    const response = await batchesClient.$get(
      {
        param: { organizationSlug: scope.organizationSlug },
        query: { projectId: scope.projectId },
      },
      { headers: scope.headers },
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      batches: [
        {
          id: alone.versionId,
          source: "files_page",
          commit: null,
          branch: "main",
          createdAt: new Date(now - 5_000).toISOString(),
          fileCount: 1,
        },
        {
          id: syncId,
          source: "content_sync",
          commit: "abc123",
          branch: "main",
          createdAt: new Date(now - 60_000).toISOString(),
          fileCount: 2,
        },
      ],
    });
  });

  it("answers 404 for a project of another workspace and 400 without a project", async () => {
    const scope = await seedScope();
    const other = await seedScope();

    const foreign = await batchesClient.$get(
      {
        param: { organizationSlug: scope.organizationSlug },
        query: { projectId: other.projectId },
      },
      { headers: scope.headers },
    );
    expect(foreign.status).toBe(404);

    const missing = await batchesClient.$get(
      // @ts-expect-error the project is required
      { param: { organizationSlug: scope.organizationSlug }, query: {} },
      { headers: scope.headers },
    );
    expect(missing.status).toBe(400);
  });

  it("builds the trigger data of a batch, with a workflow's trigger settings when asked", async () => {
    const scope = await seedScope();
    const syncId = `sync-${randomUUID()}`;
    const app = await insertSourceVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      path: "locales/en/app.json",
      workflowRunId: syncId,
      uploadSurface: "content_sync",
      commitSha: "abc123",
    });
    await insertSourceVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      path: "docs/guide.md",
      workflowRunId: syncId,
      uploadSurface: "content_sync",
    });
    await insertSourceVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      path: "docs/broken.md",
      workflowRunId: syncId,
      ingestState: "failed",
      ingestError: "could not parse",
    });

    const triggerData = batchesClient[":batchId"]["trigger-data"];
    const response = await triggerData.$get(
      {
        param: { organizationSlug: scope.organizationSlug, batchId: syncId },
        query: { projectId: scope.projectId },
      },
      { headers: scope.headers },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    if (!("triggerData" in body)) {
      throw new Error("expected trigger data");
    }
    expect(body.triggerData).toMatchObject({
      projectId: scope.projectId,
      batch: { id: syncId, source: "content_sync", commit: "abc123", branch: "main" },
      count: 2,
      newCount: 2,
      changedCount: 0,
      failedFiles: [{ path: "docs/broken.md", reason: "could not parse" }],
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    });
    expect(body.triggerData.files.map((file) => file.path)).toEqual([
      "docs/guide.md",
      "locales/en/app.json",
    ]);

    const workflow = await createVisualWorkflow({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      name: "JSON only",
      definition: {
        schemaVersion: 2,
        name: "JSON only",
        nodes: [
          {
            id: "t",
            type: "trigger.source_upload",
            config: {
              kind: "trigger.source_upload",
              startRun: "batch",
              pathPatterns: ["**/*.json"],
            },
          },
        ],
        edges: [],
        editor: { positions: {} },
      },
    });
    if (isErr(workflow)) {
      throw new Error(workflow.error.code);
    }
    const filtered = await triggerData.$get(
      {
        param: { organizationSlug: scope.organizationSlug, batchId: syncId },
        query: { projectId: scope.projectId, workflowId: workflow.value.id },
      },
      { headers: scope.headers },
    );
    expect(filtered.status).toBe(200);
    const filteredBody = await filtered.json();
    if (!("triggerData" in filteredBody)) {
      throw new Error("expected trigger data");
    }
    expect(filteredBody.triggerData.files).toEqual([
      {
        sourceFileId: app.storedFileId,
        sourceFileVersionId: app.versionId,
        repositorySourceFileId: app.repositorySourceFileId,
        path: "locales/en/app.json",
        name: "app.json",
        extension: "json",
        isNew: true,
      },
    ]);
    expect(filteredBody.triggerData.sourceFileId).toBe(app.storedFileId);
  });

  it("answers 404 for an unknown batch or workflow", async () => {
    const scope = await seedScope();
    const triggerData = batchesClient[":batchId"]["trigger-data"];

    const unknownBatch = await triggerData.$get(
      {
        param: { organizationSlug: scope.organizationSlug, batchId: "no-such-batch" },
        query: { projectId: scope.projectId },
      },
      { headers: scope.headers },
    );
    expect(unknownBatch.status).toBe(404);
    await expect(unknownBatch.json()).resolves.toMatchObject({ error: "batch_not_found" });

    const unknownWorkflow = await triggerData.$get(
      {
        param: { organizationSlug: scope.organizationSlug, batchId: "no-such-batch" },
        query: { projectId: scope.projectId, workflowId: randomUUID() },
      },
      { headers: scope.headers },
    );
    expect(unknownWorkflow.status).toBe(404);
    await expect(unknownWorkflow.json()).resolves.toMatchObject({
      error: "visual_workflow_not_found",
    });
  });

  it("refuses members who cannot manage workflows", async () => {
    const scope = await seedScope("member");
    const response = await batchesClient.$get(
      {
        param: { organizationSlug: scope.organizationSlug },
        query: { projectId: scope.projectId },
      },
      { headers: scope.headers },
    );
    expect(response.status).toBe(403);
  });
});
