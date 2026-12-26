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
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";
import { parseVisualWorkflowV3Definition } from "@/lib/visual-workflows/schema/definition-migration";
import { createEmptyVisualWorkflowDefinition } from "@/lib/visual-workflows/schema/serializers";

function serviceHeaders() {
  const password = env.WORKOS_COOKIE_PASSWORD;
  if (!password) {
    throw new Error("WORKOS_COOKIE_PASSWORD is required for internal iris route tests");
  }
  return {
    "content-type": "application/json",
    [GO_SVC_SERVICE_TOKEN_HEADER]: mintGoSvcServiceToken(password),
  };
}

const app = createApp();
const fixture = createAuthTestFixture();

const emptyVisualWorkflowDefinition = parseVisualWorkflowV3Definition(
  createEmptyVisualWorkflowDefinition("Iris flow"),
);

async function seedWorkspace(status: "active" | "archived" = "active") {
  const created = await fixture.createLocalWorkosIdentity();
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: created.organization.id,
      authorUserId: created.user.id,
      status,
      name: status === "archived" ? "Archived bot" : "Iris bot",
      instructions: "Run localisation.",
      triggerConfig: { mode: "manual" },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return { ...created, automationId: automation!.id };
}

async function seedVisualWorkflow(
  input: {
    status?: "draft" | "archived";
    revision?: number;
    published?: boolean;
  } = {},
) {
  const created = await fixture.createLocalWorkosIdentity();
  const [workflow] = await db
    .insert(schema.visualWorkflows)
    .values({
      organizationId: created.organization.id,
      authorUserId: created.user.id,
      status: input.status ?? "draft",
      name: "Iris flow",
      revision: input.revision ?? 1,
      definition: emptyVisualWorkflowDefinition,
      publishedDefinition: input.published ? emptyVisualWorkflowDefinition : null,
      publishedVersion: input.published ? 1 : null,
    })
    .returning({ id: schema.visualWorkflows.id });
  return { ...created, visualWorkflowId: workflow!.id };
}

async function postAction(
  action: string,
  payload: Record<string, unknown>,
  headers = serviceHeaders(),
) {
  return app.request("/api/internal/iris/automation-action", {
    method: "POST",
    headers,
    body: JSON.stringify({ action, payload }),
  });
}

describe("internal iris automation-action route", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("rejects requests without the go-svc service token", async () => {
    const response = await app.request("/api/internal/iris/automation-action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "workspace_automation_run_prepare", payload: {} }),
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "unauthorized" });
  });

  it("rejects a missing action or payload", async () => {
    const response = await app.request("/api/internal/iris/automation-action", {
      method: "POST",
      headers: serviceHeaders(),
      body: JSON.stringify({ action: "workspace_automation_run_prepare" }),
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_request_body",
      message: "Invalid automation action",
    });
  });

  it("rejects unknown actions and incomplete identity", async () => {
    const unknown = await postAction("explode", {
      organizationId: randomUUID(),
      userId: randomUUID(),
    });
    expect(unknown.status).toBe(400);
    await expect(unknown.json()).resolves.toMatchObject({ error: "unknown_automation_action" });

    const missing = await postAction("workspace_automation_run_prepare", {
      organizationId: randomUUID(),
    });
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      error: "invalid_request_body",
      message: "organization and user are required",
    });
  });

  it("returns not found for a missing automation or visual workflow", async () => {
    const organizationId = randomUUID();
    const userId = randomUUID();
    const run = await postAction("workspace_automation_run_prepare", {
      organizationId,
      userId,
      automationId: randomUUID(),
      idempotencyKey: "run-1",
    });
    expect(run.status).toBe(404);
    await expect(run.json()).resolves.toMatchObject({ error: "workspace_automation_not_found" });

    const publish = await postAction("publish_visual_workflow", {
      organizationId,
      userId,
      visualWorkflowId: randomUUID(),
      expectedRevision: 1,
    });
    expect(publish.status).toBe(404);
    await expect(publish.json()).resolves.toMatchObject({ error: "visual_workflow_not_found" });

    const summaries = await postAction("workspace_automation_push_summaries", {
      organizationId,
      userId,
      automationId: randomUUID(),
    });
    expect(summaries.status).toBe(404);
    await expect(summaries.json()).resolves.toMatchObject({
      error: "workspace_automation_not_found",
    });
  });

  it("returns null push summaries for an automation without push tools", async () => {
    const seeded = await seedWorkspace();
    const response = await postAction("workspace_automation_push_summaries", {
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      automationId: seeded.automationId,
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      result: {
        intercomPush: null,
        sanityPush: null,
        webflowPush: null,
        storyblokPush: null,
        brazePush: null,
        googleDrivePush: null,
        customerIoPush: null,
        iterablePush: null,
        loopsPush: null,
        hubspotPush: null,
        mailchimpPush: null,
      },
    });
  });

  it("rejects an archived or foreign-org workspace automation run", async () => {
    const archived = await seedWorkspace("archived");
    const other = await fixture.createLocalWorkosIdentity();
    const invalid = await postAction("workspace_automation_run_prepare", {
      organizationId: archived.organization.id,
      userId: archived.user.id,
      automationId: archived.automationId,
    });
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toMatchObject({
      error: "invalid_workspace_automation_run",
    });

    const run = await postAction("workspace_automation_run_prepare", {
      organizationId: archived.organization.id,
      userId: archived.user.id,
      automationId: archived.automationId,
      idempotencyKey: "run-archived",
    });
    expect(run.status).toBe(400);
    await expect(run.json()).resolves.toMatchObject({ error: "workspace_automation_archived" });

    const foreign = await postAction("workspace_automation_run_prepare", {
      organizationId: other.organization.id,
      userId: other.user.id,
      automationId: archived.automationId,
      idempotencyKey: "run-foreign",
    });
    expect(foreign.status).toBe(404);
    await expect(foreign.json()).resolves.toMatchObject({
      error: "workspace_automation_not_found",
    });
  });

  it("rejects unpublished, archived, and stale visual workflow actions", async () => {
    const draft = await seedVisualWorkflow();
    const archived = await seedVisualWorkflow({ status: "archived" });
    const stale = await seedVisualWorkflow({ revision: 2 });

    const invalidPublish = await postAction("publish_visual_workflow", {
      organizationId: draft.organization.id,
      userId: draft.user.id,
      visualWorkflowId: draft.visualWorkflowId,
      expectedRevision: 0,
    });
    expect(invalidPublish.status).toBe(400);
    await expect(invalidPublish.json()).resolves.toMatchObject({
      error: "invalid_publish_payload",
    });

    const conflict = await postAction("publish_visual_workflow", {
      organizationId: stale.organization.id,
      userId: stale.user.id,
      visualWorkflowId: stale.visualWorkflowId,
      expectedRevision: 1,
    });
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toMatchObject({ error: "version_conflict" });

    const unpublished = await postAction("visual_workflow_run_prepare", {
      organizationId: draft.organization.id,
      userId: draft.user.id,
      visualWorkflowId: draft.visualWorkflowId,
      idempotencyKey: "live-1",
    });
    expect(unpublished.status).toBe(400);
    await expect(unpublished.json()).resolves.toMatchObject({ error: "workflow_not_published" });

    const invalidRun = await postAction("visual_workflow_run_prepare", {
      organizationId: draft.organization.id,
      userId: draft.user.id,
      visualWorkflowId: draft.visualWorkflowId,
    });
    expect(invalidRun.status).toBe(400);
    await expect(invalidRun.json()).resolves.toMatchObject({
      error: "invalid_visual_workflow_run",
    });

    const invalidTest = await postAction("visual_workflow_test_prepare", {
      organizationId: draft.organization.id,
      userId: draft.user.id,
      visualWorkflowId: draft.visualWorkflowId,
      idempotencyKey: "test-1",
    });
    expect(invalidTest.status).toBe(400);
    await expect(invalidTest.json()).resolves.toMatchObject({ error: "invalid_test_payload" });

    const archivedTest = await postAction("visual_workflow_test_prepare", {
      organizationId: archived.organization.id,
      userId: archived.user.id,
      visualWorkflowId: archived.visualWorkflowId,
      idempotencyKey: "test-archived",
      definition: emptyVisualWorkflowDefinition,
      mode: "mock",
    });
    expect(archivedTest.status).toBe(404);
    await expect(archivedTest.json()).resolves.toMatchObject({
      error: "visual_workflow_not_found",
    });

    const archivedRun = await postAction("visual_workflow_run_prepare", {
      organizationId: archived.organization.id,
      userId: archived.user.id,
      visualWorkflowId: archived.visualWorkflowId,
      idempotencyKey: "live-archived",
    });
    expect(archivedRun.status).toBe(404);
    await expect(archivedRun.json()).resolves.toMatchObject({
      error: "visual_workflow_not_found",
    });
  });

  it.each(["run_workspace_automation", "test_visual_workflow", "run_visual_workflow"])(
    "no longer runs %s, which go-svc does itself",
    async (action) => {
      const response = await postAction(action, {
        organizationId: randomUUID(),
        userId: randomUUID(),
      });
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ error: "unknown_automation_action" });
    },
  );

  it("works out a run without saving it", async () => {
    const seeded = await seedVisualWorkflow({ published: true });
    const response = await postAction("visual_workflow_run_prepare", {
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      visualWorkflowId: seeded.visualWorkflowId,
      idempotencyKey: "live-1",
      inputSnapshot: { entryId: "entry-1" },
    });
    expect(response.status).toBe(200);
    const { result } = (await response.json()) as { result: Record<string, unknown> };
    expect(result).toMatchObject({
      idempotencyKey: expect.stringContaining("live-1"),
      definitionVersion: 1,
      mode: "live",
      realNodeIds: null,
      inputSnapshot: { entryId: "entry-1" },
    });
    expect(JSON.stringify(result.encryptedPayload)).not.toContain("entry-1");
    const runs = await db
      .select({ id: schema.visualWorkflowRuns.id })
      .from(schema.visualWorkflowRuns)
      .where(eq(schema.visualWorkflowRuns.visualWorkflowId, seeded.visualWorkflowId));
    expect(runs).toEqual([]);
  });

  it("does not find a run of another workspace to start", async () => {
    const identity = { organizationId: randomUUID(), userId: randomUUID() };
    const automation = await postAction("workspace_automation_run_start", {
      ...identity,
      runId: randomUUID(),
    });
    expect(automation.status).toBe(404);
    const visual = await postAction("visual_workflow_run_start", {
      ...identity,
      visualWorkflowId: randomUUID(),
      runId: randomUUID(),
    });
    expect(visual.status).toBe(404);
    const malformed = await postAction("workspace_automation_run_start", {
      ...identity,
      runId: "nope",
    });
    expect(malformed.status).toBe(400);
  });
});
