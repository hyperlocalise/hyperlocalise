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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/activity-log/visual-workflow-events", () => ({
  enqueueVisualWorkflowRunStartedActivity: vi.fn(),
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import { dispatchVisualWorkflowsForSourceBatch } from "@/lib/visual-workflows/dispatch/source-batch";
import {
  insertSourceVersion,
  seedSourceBatchProject,
} from "@/lib/visual-workflows/dispatch/source-batch.fixture";
import { listVisualWorkflowRuns } from "@/lib/visual-workflows/visual-workflow-runs";
import {
  createVisualWorkflow,
  publishVisualWorkflow,
} from "@/lib/visual-workflows/visual-workflows";

import { holdSourceUploadForReview, sweepHeldSourceUploads } from "./held-source-uploads";

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

const queue = {
  async enqueue() {
    return { ids: [randomUUID()] };
  },
};

async function seedScope() {
  const { user, organization } = await syncWorkosIdentity(
    db,
    fixture.createWorkosIdentityWithRole("admin"),
  );
  const organizationId = organization.id;
  const projectId = await seedSourceBatchProject({ organizationId, userId: user.id });
  await db
    .update(schema.projects)
    .set({ sourceReviewRequired: true })
    .where(eq(schema.projects.id, projectId));

  const workflow = async (startsPer: "file" | "batch") => {
    const created = await createVisualWorkflow({
      organizationId,
      authorUserId: user.id,
      projectId,
      name: startsPer,
      definition: {
        schemaVersion: 2,
        name: startsPer,
        nodes: [
          {
            id: "t",
            type: "trigger.source_upload",
            config: { kind: "trigger.source_upload", projectId, startRun: startsPer },
          },
        ],
        edges: [],
        editor: { positions: {} },
      },
      status: "active",
    });
    if (isErr(created)) throw new Error(JSON.stringify(created.error));
    const published = await publishVisualWorkflow({
      organizationId,
      visualWorkflowId: created.value.id,
      expectedRevision: created.value.revision,
    });
    if (isErr(published)) throw new Error(published.error.code);
    return published.value.id;
  };
  const perFile = await workflow("file");
  const perBatch = await workflow("batch");

  const upload = async (path: string, options: { workflowRunId?: string } = {}) => {
    const version = await insertSourceVersion({ organizationId, projectId, path, ...options });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId,
        projectId,
        repositorySourceFileId: version.repositorySourceFileId,
        key: `key-${randomUUID()}`,
        sourceText: "Save your changes",
        normalizedSourceText: "save your changes",
      })
      .returning({ id: schema.projectTranslationKeys.id });
    return { ...version, keyId: key!.id };
  };
  const runs = async (visualWorkflowId: string) =>
    (await listVisualWorkflowRuns({ organizationId, visualWorkflowId, limit: 50 })).length;
  return {
    organizationId,
    projectId,
    upload,
    approve: (keyId: string) =>
      db
        .update(schema.projectTranslationKeys)
        .set({ sourceApprovedAt: new Date() })
        .where(eq(schema.projectTranslationKeys.id, keyId)),
    hold: (sourceFileVersionId: string) =>
      holdSourceUploadForReview({ organizationId, sourceFileVersionId }),
    sweep: (limit?: number) => sweepHeldSourceUploads({ organizationId, queue, limit }),
    counts: async () => ({ file: await runs(perFile), batch: await runs(perBatch) }),
  };
}

describe("held source uploads", () => {
  it("starts an upload's workflows once its whole file is approved, and only once", async () => {
    const scope = await seedScope();
    const upload = await scope.upload("locales/en.json");
    expect(await scope.hold(upload.versionId)).toBe(true);

    expect(await scope.sweep()).toEqual({ released: 0, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 0, batch: 0 });

    await scope.approve(upload.keyId);
    expect(await scope.sweep()).toEqual({ released: 1, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 1, batch: 1 });

    expect(await scope.sweep()).toEqual({ released: 0, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 1, batch: 1 });
  });

  it("starts one batch run for files of a sync that are approved together", async () => {
    const scope = await seedScope();
    const workflowRunId = `sync-${randomUUID()}`;
    const first = await scope.upload("locales/a.json", { workflowRunId });
    const second = await scope.upload("locales/b.json", { workflowRunId });
    await scope.hold(first.versionId);
    await scope.hold(second.versionId);
    await scope.approve(first.keyId);
    await scope.approve(second.keyId);

    expect(await scope.sweep()).toEqual({ released: 2, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 2, batch: 1 });
  });

  it("releases every file of a sync at once, however many a sweep may take", async () => {
    const scope = await seedScope();
    const workflowRunId = `sync-${randomUUID()}`;
    for (const path of ["locales/a.json", "locales/b.json", "locales/c.json"]) {
      const upload = await scope.upload(path, { workflowRunId });
      await scope.hold(upload.versionId);
      await scope.approve(upload.keyId);
    }
    const later = await scope.upload("locales/later.json");
    await scope.hold(later.versionId);
    await scope.approve(later.keyId);

    expect(await scope.sweep(1)).toEqual({ released: 3, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 3, batch: 1 });
    expect(await scope.sweep(1)).toEqual({ released: 1, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 4, batch: 2 });
  });

  it("leaves a waiting file out of its sync's run, also before it is on hold", async () => {
    const scope = await seedScope();
    const workflowRunId = `sync-${randomUUID()}`;
    const waiting = await scope.upload("locales/a.json", { workflowRunId });
    const approved = await scope.upload("locales/b.json", { workflowRunId });
    await scope.approve(approved.keyId);

    await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: workflowRunId,
      queue,
    });
    expect((await scope.counts()).batch).toBe(1);

    await scope.hold(waiting.versionId);
    await scope.approve(waiting.keyId);
    await scope.sweep();
    expect((await scope.counts()).batch).toBe(2);
  });

  it("starts held uploads when the project stops asking for the review", async () => {
    const scope = await seedScope();
    const upload = await scope.upload("locales/en.json");
    await scope.hold(upload.versionId);
    await db
      .update(schema.projects)
      .set({ sourceReviewRequired: false })
      .where(eq(schema.projects.id, scope.projectId));

    expect(await scope.sweep()).toEqual({ released: 1, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 1, batch: 1 });
  });

  it("lets go of an upload that a newer one replaced, without starting anything", async () => {
    const scope = await seedScope();
    const old = await scope.upload("locales/en.json");
    await scope.hold(old.versionId);
    const newer = await scope.upload("locales/en.json");
    await scope.approve(old.keyId);
    await scope.approve(newer.keyId);
    await db
      .update(schema.repositorySourceFiles)
      .set({ reconciledSourceFileVersionId: newer.versionId })
      .where(eq(schema.repositorySourceFiles.id, newer.repositorySourceFileId));

    expect(await scope.sweep()).toEqual({ released: 1, failed: 0 });
    expect(await scope.counts()).toEqual({ file: 0, batch: 0 });
  });

  it("does not hold an upload with nothing to review", async () => {
    const scope = await seedScope();
    const upload = await scope.upload("locales/en.json");
    await scope.approve(upload.keyId);
    expect(await scope.hold(upload.versionId)).toBe(false);
  });
});
