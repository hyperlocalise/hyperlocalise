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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createApp } from "@/api/app";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";
import {
  insertWorkFile,
  insertWorkKey,
  setProjectTargetLocales,
} from "@/lib/visual-workflows/runtime/work-scope.fixture";
import { createEmptyVisualWorkflowDefinition } from "@/lib/visual-workflows/schema/serializers";
import { parseVisualWorkflowV3Definition } from "@/lib/visual-workflows/schema/definition-migration";

const app = createApp();
const fixture = createProjectTestFixture();

type Answer = {
  result?: {
    credentials?: unknown[];
    languageGroups?: unknown[];
    languageGroup?: { id: string; name: string; locales: string[] };
    batches?: unknown[];
    triggerData?: unknown;
    testSetup?: unknown;
    encryptedTestSetup?: Record<string, unknown>;
    preview?: { counts: Record<string, number> };
  };
  error?: string;
};

async function post(
  action: string,
  who: { organizationId: string; userId: string },
  payload: Record<string, unknown> = {},
) {
  const response = await app.request("/api/internal/iris/automation-action", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [GO_SVC_SERVICE_TOKEN_HEADER]: mintGoSvcServiceToken(env.WORKOS_COOKIE_PASSWORD!),
    },
    body: JSON.stringify({ action, payload: { ...payload, ...who } }),
  });
  return { status: response.status, ...((await response.json()) as Answer) };
}

async function setUp() {
  const { project } = await fixture.createStoredProjectFixture();
  const who = { organizationId: project.organizationId, userId: randomUUID() };
  return { project, who };
}

describe("internal iris workflow editor actions", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("saves a credential and never answers with its value", async () => {
    const { who } = await setUp();
    const created = await post("visual_workflow_credential_create", who, {
      body: { name: "Search API", value: "top-secret" },
    });
    expect(created.status).toBe(201);
    expect(JSON.stringify(created)).not.toContain("top-secret");

    const listed = await post("visual_workflow_credentials", who);
    expect(listed.result?.credentials).toMatchObject([{ name: "Search API" }]);
    expect(JSON.stringify(listed)).not.toContain("top-secret");

    const other = await setUp();
    expect((await post("visual_workflow_credentials", other.who)).result?.credentials).toEqual([]);

    const refused = await post("visual_workflow_credential_create", who, {
      body: { name: "", value: "top-secret" },
    });
    expect(refused).toMatchObject({ status: 400, error: "invalid_credential" });
    expect(JSON.stringify(refused)).not.toContain("top-secret");
  });

  it("encrypts a test setup without the steps that are gone, and reads it back", async () => {
    const { who } = await setUp();
    const testSetup = {
      data: { trigger: { customer: "Real Person" }, gone: { secret: "old" } },
      realNodeIds: ["http", "gone"],
      failures: { gone: { code: "timeout" } },
    };
    const encrypted = await post("visual_workflow_test_setup_encrypt", who, {
      testSetup,
      nodeIds: ["trigger", "http"],
    });
    expect(encrypted.status).toBe(200);
    expect(JSON.stringify(encrypted)).not.toContain("Real Person");

    const [workflow] = await db
      .insert(schema.visualWorkflows)
      .values({
        organizationId: who.organizationId,
        name: "Test me",
        definition: createEmptyVisualWorkflowDefinition(),
        encryptedTestSetup: encrypted.result!.encryptedTestSetup,
      })
      .returning({ id: schema.visualWorkflows.id });
    const read = await post("visual_workflow_test_setup", who, { visualWorkflowId: workflow!.id });
    expect(read.result?.testSetup).toEqual({
      data: { trigger: { customer: "Real Person" } },
      realNodeIds: ["http"],
      failures: {},
    });

    const other = await setUp();
    const hidden = await post("visual_workflow_test_setup", other.who, {
      visualWorkflowId: workflow!.id,
    });
    expect(hidden.result?.testSetup).toEqual({ data: {}, realNodeIds: [], failures: {} });
  });

  it("says when a test setup is too large, and refuses one it can't read", async () => {
    const { who } = await setUp();
    const encrypt = (testSetup: unknown) =>
      post("visual_workflow_test_setup_encrypt", who, { testSetup, nodeIds: ["trigger"] });
    expect(await encrypt({ data: { trigger: { text: "a".repeat(512_001) } } })).toMatchObject({
      status: 400,
      error: "invalid_test_setup",
      message: "Test data is too large to save.",
    });
    expect(await encrypt({ data: [] })).toMatchObject({ status: 400, error: "invalid_test_setup" });
  });

  it("creates, changes and deletes language groups of one workspace", async () => {
    const { who } = await setUp();
    const created = await post("language_group_create", who, {
      body: { name: "CJK", locales: ["ja-jp", "ko", "JA-JP"] },
    });
    expect(created.status).toBe(201);
    const groupId = created.result!.languageGroup!.id;
    expect(created.result?.languageGroup?.locales).toEqual(["ja-JP", "ko"]);

    expect(
      await post("language_group_create", who, { body: { name: "CJK", locales: ["zh"] } }),
    ).toMatchObject({ status: 409, error: "language_group_name_taken" });
    expect(
      await post("language_group_create", who, { body: { name: "Bad", locales: ["not a code"] } }),
    ).toMatchObject({ status: 400, error: "invalid_language_group_payload" });

    const other = await setUp();
    for (const action of ["language_group_update", "language_group_delete"]) {
      expect(await post(action, other.who, { groupId, body: { name: "Taken" } })).toMatchObject({
        status: 404,
        error: "language_group_not_found",
      });
    }

    const renamed = await post("language_group_update", who, { groupId, body: { name: "Asia" } });
    expect(renamed.result?.languageGroup).toMatchObject({ id: groupId, name: "Asia" });
    expect((await post("language_group_delete", who, { groupId })).status).toBe(200);
    expect((await post("language_groups", who)).result?.languageGroups).toEqual([]);
  });

  it("lists past syncs, their trigger data and the work a scope covers", async () => {
    const { project, who } = await setUp();
    await setProjectTargetLocales(project, ["fr-FR"]);
    const home = await insertWorkFile(project, "locales/home.json", { workflowRunId: "sync-1" });
    await insertWorkKey(project, home, "home.title", { words: 3 });

    const batches = await post("visual_workflow_batches", who, { projectId: project.id });
    expect(batches.result?.batches).toMatchObject([{ id: "sync-1", fileCount: 1 }]);
    const data = await post("visual_workflow_batch_trigger_data", who, {
      projectId: project.id,
      batchId: "sync-1",
    });
    expect(data.result?.triggerData).toMatchObject({ projectId: project.id, count: 1 });
    expect(
      await post("visual_workflow_batch_trigger_data", who, {
        projectId: project.id,
        batchId: "sync-2",
      }),
    ).toMatchObject({ status: 404, error: "batch_not_found" });

    const body = {
      projectId: project.id,
      scope: {
        files: { mode: "project" },
        languages: { mode: "project" },
        strings: { state: "all" },
      },
    };
    const preview = await post("visual_workflow_scope_preview", who, { body });
    expect(preview.result?.preview?.counts).toMatchObject({ files: 1, languages: 1, words: 3 });

    const other = await setUp();
    expect(
      await post("visual_workflow_batches", other.who, { projectId: project.id }),
    ).toMatchObject({ status: 404, error: "project_not_found" });
    expect(await post("visual_workflow_scope_preview", other.who, { body })).toMatchObject({
      status: 404,
      error: "project_not_found",
    });
  });

  it("cancels a run, and retries only a failed one that the person confirmed", async () => {
    const { project, who } = await setUp();
    const [workflow] = await db
      .insert(schema.visualWorkflows)
      .values({
        organizationId: project.organizationId,
        name: "Iris flow",
        definition: parseVisualWorkflowV3Definition(
          createEmptyVisualWorkflowDefinition("Iris flow"),
        ),
      })
      .returning({ id: schema.visualWorkflows.id });
    const [run] = await db
      .insert(schema.visualWorkflowRuns)
      .values({
        organizationId: project.organizationId,
        visualWorkflowId: workflow!.id,
        triggerSource: "manual",
        status: "running",
      })
      .returning({ id: schema.visualWorkflowRuns.id });
    const ids = { visualWorkflowId: workflow!.id, runId: run!.id };

    const other = await setUp();
    expect(await post("visual_workflow_run_cancel", other.who, ids)).toMatchObject({
      status: 404,
      error: "visual_workflow_run_not_found",
    });
    expect((await post("visual_workflow_run_cancel", who, ids)).status).toBe(202);
    const [stored] = await db
      .select()
      .from(schema.visualWorkflowRuns)
      .where(eq(schema.visualWorkflowRuns.id, run!.id));
    expect(stored?.cancelRequestedAt).toBeInstanceOf(Date);

    expect(await post("visual_workflow_run_retry", who, ids)).toMatchObject({
      status: 400,
      error: "retry_acknowledgement_required",
    });
    expect(
      await post("visual_workflow_run_retry", who, {
        ...ids,
        body: { acknowledgePossibleDuplication: true },
      }),
    ).toMatchObject({ status: 400, error: "run_not_retryable" });
  });
});
