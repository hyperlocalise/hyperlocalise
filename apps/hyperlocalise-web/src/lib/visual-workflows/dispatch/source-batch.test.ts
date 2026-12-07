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

import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/activity-log/visual-workflow-events", () => ({
  enqueueVisualWorkflowRunStartedActivity: vi.fn(),
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import type { VisualWorkflowExecutionQueue } from "@/lib/workflow/types";

import type {
  VisualWorkflowDefinition,
  VisualWorkflowSourceUploadTriggerConfig,
} from "../schema/types";
import { dispatchVisualWorkflowsForSourceUpload } from "../visual-workflow-dispatcher";
import { listVisualWorkflowRuns } from "../visual-workflow-runs";
import { createVisualWorkflow, publishVisualWorkflow } from "../visual-workflows";
import { buildVisualWorkflowSourceBatchIdempotencyKey } from "./idempotency";
import {
  dispatchSourceBatchForIngestedVersion,
  dispatchSourceBatchWhenSyncStored,
  dispatchVisualWorkflowsForSourceBatch,
  listRecentSourceUploadBatches,
  readSourceBatchTriggerData,
  SOURCE_BATCH_CLAIM_LEASE_MS,
  sweepSourceUploadBatches,
} from "./source-batch";
import { insertSourceVersion, seedSourceBatchProject } from "./source-batch.fixture";
import type { SourceUploadTriggerPayload } from "./source-upload-payload";

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

async function seedScope() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  const { user, organization } = await syncWorkosIdentity(db, identity);
  const projectId = await seedSourceBatchProject({
    organizationId: organization.id,
    userId: user.id,
  });
  return { organizationId: organization.id, userId: user.id, projectId };
}

type Scope = Awaited<ReturnType<typeof seedScope>>;

async function createUploadWorkflow(
  scope: Scope,
  name: string,
  config: Partial<VisualWorkflowSourceUploadTriggerConfig> = {},
) {
  const definition: VisualWorkflowDefinition = {
    schemaVersion: 2,
    name,
    nodes: [
      {
        id: "t",
        type: "trigger.source_upload",
        config: { kind: "trigger.source_upload", projectId: scope.projectId, ...config },
      },
    ],
    edges: [],
    editor: { positions: {} },
  };
  const created = await createVisualWorkflow({
    organizationId: scope.organizationId,
    authorUserId: scope.userId,
    projectId: scope.projectId,
    name,
    definition,
    status: "active",
  });
  if (isErr(created)) {
    throw new Error(`failed to create visual workflow: ${JSON.stringify(created.error)}`);
  }
  const published = await publishVisualWorkflow({
    organizationId: scope.organizationId,
    visualWorkflowId: created.value.id,
    expectedRevision: created.value.revision,
  });
  if (isErr(published)) throw new Error(published.error.code);
  return published.value;
}

function trackingQueue() {
  const enqueued: string[] = [];
  return {
    enqueued,
    queue: {
      async enqueue(event: { visualWorkflowRunId: string }) {
        enqueued.push(event.visualWorkflowRunId);
        return { ids: [`visual-${enqueued.length}`] };
      },
    },
  };
}

async function runPayloads(scope: Scope, visualWorkflowId: string) {
  const runs = await listVisualWorkflowRuns({
    organizationId: scope.organizationId,
    visualWorkflowId,
    limit: 50,
  });
  return runs.map((run) => {
    // A run stores its workflow's definition beside what the trigger gave it.
    const {
      definitionSnapshot: _definition,
      executionPlanVersion: _plan,
      ...payload
    } = run.inputSnapshot;
    return {
      idempotencyKey: run.idempotencyKey,
      payload: payload as unknown as SourceUploadTriggerPayload,
    };
  });
}

const versionsTable = schema.repositorySourceFileVersions;

function claimsOf(versionIds: string[]) {
  return db
    .select({
      id: versionsTable.id,
      claimId: versionsTable.automationBatchClaimId,
      claimedAt: versionsTable.automationBatchClaimedAt,
      dispatchedAt: versionsTable.automationBatchDispatchedAt,
    })
    .from(versionsTable)
    .where(inArray(versionsTable.id, versionIds));
}

/** Moves the claims of a batch back past their lease, as if that much time had passed. */
async function expireClaims(runId: string) {
  await db
    .update(versionsTable)
    .set({
      automationBatchClaimedAt: new Date(Date.now() - SOURCE_BATCH_CLAIM_LEASE_MS - 60_000),
    })
    .where(eq(versionsTable.workflowRunId, runId));
}

/** A queue that fails for the given workflows and records the runs it took for the others. */
function queueFailingFor(failing: Set<string>) {
  const enqueued: string[] = [];
  return {
    enqueued,
    queue: {
      async enqueue(event: { visualWorkflowRunId: string; visualWorkflowId: string }) {
        if (failing.has(event.visualWorkflowId)) throw new Error("queue went away");
        enqueued.push(event.visualWorkflowRunId);
        return { ids: [`visual-${enqueued.length}`] };
      },
    },
  };
}

function versionFor(scope: Scope, runId: string | null) {
  return (path: string, extra: Partial<Parameters<typeof insertSourceVersion>[0]> = {}) =>
    insertSourceVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      path,
      workflowRunId: runId,
      ...extra,
    });
}

describe("source batch dispatch", () => {
  it("starts one run for the files of a batch and names the ones that failed", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const perFile = await createUploadWorkflow(scope, "Per file");
    const runId = `run-${randomUUID()}`;
    const store = versionFor(scope, runId);
    const app = await store("locales/en/app.json", {
      uploadSurface: "content_sync",
      commitSha: "abc123",
    });
    const checkout = await store("locales/en/checkout.json", { uploadSurface: "content_sync" });
    await store("locales/en/broken.json", {
      ingestState: "failed",
      ingestError: "the file format could not be parsed into translation keys",
    });
    const stillReading = await store("locales/en/slow.json", { ingestState: "ingesting" });

    const { queue, enqueued } = trackingQueue();
    const first = await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
      queue,
    });
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ outcome: "enqueued", inserted: true, enqueued: true });
    expect(enqueued).toHaveLength(1);

    const runs = await runPayloads(scope, batch.id);
    expect(runs).toHaveLength(1);
    const claims = await claimsOf([app.versionId, checkout.versionId]);
    expect(new Set(claims.map((row) => row.claimId)).size).toBe(1);
    expect(claims.every((row) => row.dispatchedAt instanceof Date)).toBe(true);
    expect(runs[0]?.idempotencyKey).toBe(
      buildVisualWorkflowSourceBatchIdempotencyKey({
        visualWorkflowId: batch.id,
        batchId: runId,
        claimId: claims[0]!.claimId!,
      }),
    );
    expect(runs[0]?.payload).toEqual({
      projectId: scope.projectId,
      batch: {
        id: runId,
        source: "content_sync",
        commit: "abc123",
        branch: "main",
        startRun: "batch",
        claimId: claims[0]!.claimId,
      },
      files: [
        {
          sourceFileId: app.storedFileId,
          sourceFileVersionId: app.versionId,
          repositorySourceFileId: app.repositorySourceFileId,
          path: "locales/en/app.json",
          name: "app.json",
          extension: "json",
          isNew: true,
        },
        {
          sourceFileId: checkout.storedFileId,
          sourceFileVersionId: checkout.versionId,
          repositorySourceFileId: checkout.repositorySourceFileId,
          path: "locales/en/checkout.json",
          name: "checkout.json",
          extension: "json",
          isNew: true,
        },
      ],
      count: 2,
      newCount: 2,
      changedCount: 0,
      failedFiles: [
        {
          path: "locales/en/broken.json",
          reason: "the file format could not be parsed into translation keys",
        },
      ],
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      sourceFileId: app.storedFileId,
      sourcePath: "locales/en/app.json",
      fileName: "app.json",
      fileExtension: "json",
      branchName: "main",
      isNewFile: true,
    });
    // The batch dispatch leaves workflows that run per file alone.
    expect(await runPayloads(scope, perFile.id)).toHaveLength(0);

    // Nothing is left to claim, so calling again starts nothing.
    const again = await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
      queue,
    });
    expect(again).toEqual([]);

    // The file that was still being read arrives late and gets a run of its own.
    await db
      .update(schema.repositorySourceFileVersions)
      .set({ ingestState: "ingested" })
      .where(eq(schema.repositorySourceFileVersions.id, stillReading.versionId));
    const late = await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
      queue,
    });
    expect(late).toHaveLength(1);
    const afterLate = await runPayloads(scope, batch.id);
    expect(afterLate).toHaveLength(2);
    expect(
      afterLate.map((run) => run.payload.files.map((file) => file.path).join(", ")).sort(),
    ).toEqual(["locales/en/app.json, locales/en/checkout.json", "locales/en/slow.json"]);
  });

  it("keeps a batch waiting when its run could not start, and starts it once on the next try", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const runId = `run-${randomUUID()}`;
    const store = versionFor(scope, runId);
    await store("locales/en/app.json", { uploadSurface: "content_sync" });
    await store("locales/en/checkout.json", { uploadSurface: "content_sync" });
    const input = {
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
    };

    const { queue, enqueued } = trackingQueue();
    const brokenQueue = {
      async enqueue(): Promise<never> {
        throw new Error("queue went away");
      },
    };
    await expect(
      dispatchVisualWorkflowsForSourceBatch({ ...input, queue: brokenQueue }),
    ).rejects.toThrow("source_batch_dispatch_incomplete");
    expect(enqueued).toHaveLength(0);

    // The claim holds the files until its lease runs out: that is the wait before a retry.
    expect(await dispatchVisualWorkflowsForSourceBatch({ ...input, queue })).toEqual([]);
    expect(enqueued).toHaveLength(0);

    await expireClaims(runId);
    const retried = await dispatchVisualWorkflowsForSourceBatch({ ...input, queue });
    expect(retried).toHaveLength(1);
    expect(enqueued).toHaveLength(1);
    const runs = await runPayloads(scope, batch.id);
    expect(runs).toHaveLength(1);
    expect((runs[0]?.payload as { count: number }).count).toBe(2);

    expect(await dispatchVisualWorkflowsForSourceBatch({ ...input, queue })).toEqual([]);
  });

  it("starts no workflow twice when a claim is retried after files joined and a workflow was republished", async () => {
    const scope = await seedScope();
    const started = await createUploadWorkflow(scope, "Starts", { startRun: "batch" });
    const failing = await createUploadWorkflow(scope, "Fails", { startRun: "batch" });
    const runId = `run-${randomUUID()}`;
    const store = versionFor(scope, runId);
    await store("locales/en/app.json");
    await store("locales/en/checkout.json");
    const input = {
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
    };

    const broken = queueFailingFor(new Set([failing.id]));
    await expect(
      dispatchVisualWorkflowsForSourceBatch({ ...input, queue: broken.queue }),
    ).rejects.toThrow("source_batch_dispatch_incomplete");
    expect(broken.enqueued).toHaveLength(1);
    expect(await runPayloads(scope, started.id)).toHaveLength(1);

    // A file joins the batch, and the workflow that started is published again.
    const joined = await store("locales/en/late.json");
    const republished = await publishVisualWorkflow({
      organizationId: scope.organizationId,
      visualWorkflowId: started.id,
      expectedRevision: started.revision,
    });
    if (isErr(republished)) throw new Error(republished.error.code);

    await expireClaims(runId);
    const { queue, enqueued } = trackingQueue();
    const retried = await dispatchVisualWorkflowsForSourceBatch({ ...input, queue });
    expect(retried).toHaveLength(2);
    // Both runs exist from the first try (the second only failed to be queued): none is added.
    expect(retried.some((result) => result.inserted)).toBe(false);

    const pathsOf = async (visualWorkflowId: string) =>
      (await runPayloads(scope, visualWorkflowId))
        .map((run) => run.payload.files.map((file) => file.path).join(", "))
        .sort();
    // The claim is retried as it was: the late file is not in it.
    expect(await pathsOf(started.id)).toEqual(["locales/en/app.json, locales/en/checkout.json"]);
    expect(await pathsOf(failing.id)).toEqual(["locales/en/app.json, locales/en/checkout.json"]);
    expect((await claimsOf([joined.versionId]))[0]).toMatchObject({
      claimId: null,
      dispatchedAt: null,
    });

    // The late file starts its own runs, in a claim of its own.
    const late = await dispatchVisualWorkflowsForSourceBatch({ ...input, queue });
    expect(late).toHaveLength(2);
    expect(late.every((result) => result.inserted)).toBe(true);
    expect(await pathsOf(started.id)).toEqual([
      "locales/en/app.json, locales/en/checkout.json",
      "locales/en/late.json",
    ]);
    expect(await pathsOf(failing.id)).toEqual([
      "locales/en/app.json, locales/en/checkout.json",
      "locales/en/late.json",
    ]);
    expect(enqueued.length).toBeGreaterThanOrEqual(3);
    expect(await dispatchVisualWorkflowsForSourceBatch({ ...input, queue })).toEqual([]);
  });

  it("holds no row lock on the batch's files while it starts their runs", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const runId = `run-${randomUUID()}`;
    const version = await versionFor(scope, runId)("locales/en/app.json");
    let lockedDuringEnqueue: unknown;
    const queue = {
      async enqueue() {
        // NOWAIT fails at once if a transaction still holds the row.
        lockedDuringEnqueue = await db
          .transaction((tx) =>
            tx
              .select({ id: versionsTable.id })
              .from(versionsTable)
              .where(eq(versionsTable.id, version.versionId))
              .for("update", { noWait: true }),
          )
          .then(
            () => false,
            () => true,
          );
        return { ids: ["visual-1"] };
      },
    };

    const results = await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
      queue,
    });
    expect(results).toHaveLength(1);
    expect(lockedDuringEnqueue).toBe(false);
    expect(await runPayloads(scope, batch.id)).toHaveLength(1);
  });

  it("gives each file to one caller when several dispatch the same batch at once", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const runId = `run-${randomUUID()}`;
    const store = versionFor(scope, runId);
    const paths = Array.from({ length: 12 }, (_, index) => `locales/en/file-${index}.json`);
    for (const path of paths) {
      await store(path);
    }

    const { queue } = trackingQueue();
    await Promise.all(
      Array.from({ length: 5 }, () =>
        dispatchVisualWorkflowsForSourceBatch({
          organizationId: scope.organizationId,
          projectId: scope.projectId,
          batchId: runId,
          queue,
        }),
      ),
    );

    const runs = await runPayloads(scope, batch.id);
    const dispatchedPaths = runs.flatMap((run) => run.payload.files.map((file) => file.path));
    expect(dispatchedPaths.sort()).toEqual([...paths].sort());
    expect(runs).toHaveLength(1);
  });

  it("leaves out files by path, by new-or-updated and by unchanged content", async () => {
    const scope = await seedScope();
    const jsonOnly = await createUploadWorkflow(scope, "JSON only", {
      startRun: "batch",
      pathPatterns: ["locales/**/*.json"],
    });
    const newOnly = await createUploadWorkflow(scope, "New only", {
      startRun: "batch",
      uploads: "new",
    });
    const changedOnly = await createUploadWorkflow(scope, "Changed only", {
      startRun: "batch",
      skipUnchanged: true,
    });
    const everything = await createUploadWorkflow(scope, "Everything", { startRun: "batch" });
    const markdownOnly = await createUploadWorkflow(scope, "Markdown only", {
      startRun: "batch",
      pathPatterns: ["**/*.md"],
    });

    const earlier = versionFor(scope, `run-${randomUUID()}`);
    const before = new Date(Date.now() - 60 * 60_000);
    await earlier("locales/en/same.json", { sourceHash: "hash-same", createdAt: before });
    await earlier("locales/en/edited.json", { sourceHash: "hash-old", createdAt: before });

    const runId = `run-${randomUUID()}`;
    const store = versionFor(scope, runId);
    await store("locales/en/same.json", { sourceHash: "hash-same" });
    await store("locales/en/edited.json", { sourceHash: "hash-new" });
    await store("locales/en/added.json", { sourceHash: "hash-added" });
    await store("docs/guide.txt", { sourceHash: "hash-guide" });

    const { queue } = trackingQueue();
    const results = await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
      queue,
    });
    // No file is left for the Markdown workflow, so it starts no run.
    expect(results).toHaveLength(4);
    expect(await runPayloads(scope, markdownOnly.id)).toHaveLength(0);

    const pathsOf = async (visualWorkflowId: string) => {
      const [run] = await runPayloads(scope, visualWorkflowId);
      return run?.payload.files.map((file) => file.path);
    };
    expect(await pathsOf(jsonOnly.id)).toEqual([
      "locales/en/added.json",
      "locales/en/edited.json",
      "locales/en/same.json",
    ]);
    expect(await pathsOf(newOnly.id)).toEqual(["docs/guide.txt", "locales/en/added.json"]);
    expect(await pathsOf(changedOnly.id)).toEqual([
      "docs/guide.txt",
      "locales/en/added.json",
      "locales/en/edited.json",
    ]);
    const [all] = await runPayloads(scope, everything.id);
    expect(all?.payload).toMatchObject({ count: 4, newCount: 2, changedCount: 2 });
    expect(all?.payload.files.find((file) => file.path === "locales/en/same.json")?.isNew).toBe(
      false,
    );
  });

  it("takes the newest version when a batch holds a file twice, and skips other projects", async () => {
    const scope = await seedScope();
    const otherProjectId = await seedSourceBatchProject(scope);
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const runId = `run-${randomUUID()}`;
    const store = versionFor(scope, runId);
    await store("a.json", { ingestState: "skipped", createdAt: new Date(Date.now() - 5_000) });
    const newest = await store("a.json");
    await insertSourceVersion({
      organizationId: scope.organizationId,
      projectId: otherProjectId,
      path: "b.json",
      workflowRunId: runId,
    });

    const { queue } = trackingQueue();
    await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      batchId: runId,
      queue,
    });
    // The other project has the same run id but the workflow is for this project only.
    await dispatchVisualWorkflowsForSourceBatch({
      organizationId: scope.organizationId,
      projectId: otherProjectId,
      batchId: runId,
      queue,
    });

    const runs = await runPayloads(scope, batch.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.payload.files).toEqual([
      expect.objectContaining({ sourceFileVersionId: newest.versionId, isNew: true }),
    ]);
  });

  it("keeps workflows that run per file as they were, with the batch fields added", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const perFile = await createUploadWorkflow(scope, "Per file", { startRun: "file" });
    const legacy = await createUploadWorkflow(scope, "Legacy");
    const runId = `run-${randomUUID()}`;
    const version = await versionFor(scope, runId)("locales/en/app.json", {
      uploadSurface: "files_page",
    });

    const { queue } = trackingQueue();
    const results = await dispatchVisualWorkflowsForSourceUpload({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileId: version.storedFileId,
      sourceFileVersionId: version.versionId,
      sourcePath: "locales/en/app.json",
      queue,
    });
    expect(results).toHaveLength(2);
    expect(await runPayloads(scope, batch.id)).toHaveLength(0);

    for (const workflow of [perFile, legacy]) {
      const runs = await runPayloads(scope, workflow.id);
      expect(runs).toHaveLength(1);
      expect(runs[0]?.payload).toEqual({
        projectId: scope.projectId,
        batch: {
          id: runId,
          source: "files_page",
          commit: null,
          branch: "main",
          startRun: "file",
          claimId: null,
        },
        files: [
          {
            sourceFileId: version.storedFileId,
            sourceFileVersionId: version.versionId,
            repositorySourceFileId: version.repositorySourceFileId,
            path: "locales/en/app.json",
            name: "app.json",
            extension: "json",
            isNew: true,
          },
        ],
        count: 1,
        newCount: 1,
        changedCount: 0,
        failedFiles: [],
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
        sourceFileId: version.storedFileId,
        sourcePath: "locales/en/app.json",
        fileName: "app.json",
        fileExtension: "json",
        branchName: "main",
        isNewFile: true,
      });
    }
  });

  it("starts a batch of one for a version stored on its own, and waits for the others", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const { queue } = trackingQueue();

    const alone = await versionFor(scope, null)("alone.json");
    const started = await dispatchSourceBatchForIngestedVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileVersionId: alone.versionId,
      queue,
    });
    expect(started).toHaveLength(1);
    // The ingest step can run twice; the version is claimed once.
    const repeated = await dispatchSourceBatchForIngestedVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileVersionId: alone.versionId,
      queue,
    });
    expect(repeated).toEqual([]);

    const runId = `run-${randomUUID()}`;
    const together = await versionFor(scope, runId)("together.json");
    const waiting = await dispatchSourceBatchForIngestedVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileVersionId: together.versionId,
      queue,
    });
    expect(waiting).toEqual([]);

    const runs = await runPayloads(scope, batch.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.payload.batch.id).toBe(alone.versionId);
    expect(runs[0]?.payload.files.map((file) => file.path)).toEqual(["alone.json"]);

    // A sync that has finished storing starts the run for its own files.
    await dispatchSourceBatchWhenSyncStored({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      runId,
      waitTimeoutMs: 0,
      queue,
    });
    expect(await runPayloads(scope, batch.id)).toHaveLength(2);
  });

  it("starts a run for one file when its read is retried long after its batch", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const runId = `run-${randomUUID()}`;
    const old = new Date(Date.now() - 3 * 24 * 60 * 60_000);
    const store = versionFor(scope, runId);
    // Stored before anything claimed batches; it must not ride along with the retry.
    await store("old-neighbour.json", { createdAt: old });
    // A file of the batch that failed long ago was named in the batch's own run.
    await store("old-broken.json", { createdAt: old, ingestState: "failed", ingestError: "bad" });
    const retried = await store("retried.json", { createdAt: old });

    const { queue } = trackingQueue();
    await dispatchSourceBatchForIngestedVersion({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileVersionId: retried.versionId,
      queue,
    });

    const runs = await runPayloads(scope, batch.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.payload.files.map((file) => file.path)).toEqual(["retried.json"]);
    expect(runs[0]?.payload.failedFiles).toEqual([]);
  });
});

describe("source upload batch sweep", () => {
  it("starts quiet uploads and abandoned syncs, and leaves the rest", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const now = new Date();
    const ago = (ms: number) => new Date(now.getTime() - ms);

    const quietUpload = `quiet-${randomUUID()}`;
    await versionFor(scope, quietUpload)("quiet/a.json", { createdAt: ago(5 * 60_000) });
    await versionFor(scope, quietUpload)("quiet/b.json", { createdAt: ago(2 * 60_000) });
    await versionFor(scope, quietUpload)("quiet/failed.json", {
      createdAt: ago(2 * 60_000),
      ingestState: "failed",
    });

    const freshUpload = `fresh-${randomUUID()}`;
    await versionFor(scope, freshUpload)("fresh/a.json", { createdAt: ago(5 * 60_000) });
    await versionFor(scope, freshUpload)("fresh/b.json", { createdAt: ago(10_000) });

    const readingUpload = `reading-${randomUUID()}`;
    await versionFor(scope, readingUpload)("reading/a.json", { createdAt: ago(5 * 60_000) });
    await versionFor(scope, readingUpload)("reading/b.json", {
      createdAt: ago(5 * 60_000),
      ingestState: "ingesting",
    });

    const runningSync = `sync-${randomUUID()}`;
    await versionFor(scope, runningSync)("running/a.json", {
      createdAt: ago(5 * 60_000),
      uploadSurface: "gitlab_content_sync",
    });

    const deadSync = `dead-${randomUUID()}`;
    await versionFor(scope, deadSync)("dead/a.json", {
      createdAt: ago(20 * 60_000),
      uploadSurface: "content_sync",
    });

    const onlyFailed = `failed-${randomUUID()}`;
    await versionFor(scope, onlyFailed)("failed/a.json", {
      createdAt: ago(5 * 60_000),
      ingestState: "failed",
    });

    const ancient = `ancient-${randomUUID()}`;
    await versionFor(scope, ancient)("ancient/a.json", {
      createdAt: ago(3 * 24 * 60 * 60_000),
    });

    const { queue } = trackingQueue();
    const result = await sweepSourceUploadBatches({
      now,
      organizationId: scope.organizationId,
      queue,
    });
    expect(result).toEqual({ batches: 2, runs: 2, failed: 0 });

    const runs = await runPayloads(scope, batch.id);
    expect(runs.map((run) => run.payload.batch.id).sort()).toEqual([deadSync, quietUpload].sort());
    const quiet = runs.find((run) => run.payload.batch.id === quietUpload);
    expect(quiet?.payload.files.map((file) => file.path)).toEqual(["quiet/a.json", "quiet/b.json"]);
    expect(quiet?.payload.failedFiles.map((file) => file.path)).toEqual(["quiet/failed.json"]);

    // A second tick finds nothing new.
    const second = await sweepSourceUploadBatches({
      now,
      organizationId: scope.organizationId,
      queue,
    });
    expect(second).toEqual({ batches: 0, runs: 0, failed: 0 });

    // Later the fresh upload has gone quiet and the sync is taken as dead.
    const later = await sweepSourceUploadBatches({
      now: new Date(now.getTime() + 20 * 60_000),
      organizationId: scope.organizationId,
      queue,
    });
    expect(later.batches).toBe(2);
    const laterRuns = await runPayloads(scope, batch.id);
    expect(laterRuns.map((run) => run.payload.batch.id).sort()).toEqual(
      [deadSync, quietUpload, freshUpload, runningSync].sort(),
    );
  });

  it("backs off a batch that failed, so it does not hold newer batches back", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const ago = (ms: number) => new Date(Date.now() - ms);
    const older = `older-${randomUUID()}`;
    await versionFor(scope, older)("older/a.json", { createdAt: ago(10 * 60_000) });
    const newer = `newer-${randomUUID()}`;
    await versionFor(scope, newer)("newer/a.json", { createdAt: ago(5 * 60_000) });
    const sweep = (queue: VisualWorkflowExecutionQueue) =>
      sweepSourceUploadBatches({ organizationId: scope.organizationId, limit: 1, queue });

    const broken = queueFailingFor(new Set([batch.id]));
    expect(await sweep(broken.queue)).toEqual({ batches: 0, runs: 0, failed: 1 });

    // The oldest batch is in its backoff, so the next tick takes the newer one.
    const { queue } = trackingQueue();
    expect(await sweep(queue)).toEqual({ batches: 1, runs: 1, failed: 0 });
    expect(await sweep(queue)).toEqual({ batches: 0, runs: 0, failed: 0 });

    // Once the backoff is over the older batch is retried, under the key it first had.
    await expireClaims(older);
    expect(await sweep(queue)).toEqual({ batches: 1, runs: 1, failed: 0 });
    const runs = await runPayloads(scope, batch.id);
    expect(runs.map((run) => run.payload.batch.id).sort()).toEqual([newer, older].sort());
  });

  it("retries a single upload and a late retry whose runs did not all start", async () => {
    const scope = await seedScope();
    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    const second = await createUploadWorkflow(scope, "Per sync too", { startRun: "batch" });
    const runId = `run-${randomUUID()}`;
    const old = new Date(Date.now() - 3 * 24 * 60 * 60_000);
    const alone = await versionFor(scope, null)("alone.json");
    const late = await versionFor(scope, runId)("late.json", { createdAt: old });

    // One of the two workflows could not start, for the upload and for the late retry.
    const broken = queueFailingFor(new Set([second.id]));
    for (const version of [alone, late]) {
      await expect(
        dispatchSourceBatchForIngestedVersion({
          organizationId: scope.organizationId,
          projectId: scope.projectId,
          sourceFileVersionId: version.versionId,
          queue: broken.queue,
        }),
      ).rejects.toThrow("source_batch_dispatch_incomplete");
    }
    expect(broken.enqueued).toHaveLength(2);

    // The step retries at once, inside the lease: it takes nothing, and leaves it to the sweep.
    const { queue, enqueued } = trackingQueue();
    expect(
      await dispatchSourceBatchForIngestedVersion({
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        sourceFileVersionId: alone.versionId,
        queue,
      }),
    ).toEqual([]);
    const sweep = () => sweepSourceUploadBatches({ organizationId: scope.organizationId, queue });
    expect(await sweep()).toEqual({ batches: 0, runs: 0, failed: 0 });

    // Once the lease runs out the sweep retakes both claims, and starts only what was missing.
    await db
      .update(versionsTable)
      .set({
        automationBatchClaimedAt: new Date(Date.now() - SOURCE_BATCH_CLAIM_LEASE_MS - 60_000),
      })
      .where(inArray(versionsTable.id, [alone.versionId, late.versionId]));
    expect(await sweep()).toEqual({ batches: 2, runs: 4, failed: 0 });
    expect(enqueued).toHaveLength(2);
    expect(await runPayloads(scope, batch.id)).toHaveLength(2);
    const secondRuns = await runPayloads(scope, second.id);
    expect(secondRuns.map((run) => run.payload.batch.id).sort()).toEqual(
      [alone.versionId, runId].sort(),
    );
    for (const row of await claimsOf([alone.versionId, late.versionId])) {
      expect(row.dispatchedAt).toBeInstanceOf(Date);
    }
    expect(await sweep()).toEqual({ batches: 0, runs: 0, failed: 0 });
  });

  it("claims batches even when no workflow runs per batch, so they never start one later", async () => {
    const scope = await seedScope();
    const runId = `run-${randomUUID()}`;
    const version = await versionFor(scope, runId)("a.json", {
      createdAt: new Date(Date.now() - 5 * 60_000),
    });

    const { queue } = trackingQueue();
    const result = await sweepSourceUploadBatches({ organizationId: scope.organizationId, queue });
    expect(result).toEqual({ batches: 1, runs: 0, failed: 0 });

    const [row] = await db
      .select({ dispatchedAt: schema.repositorySourceFileVersions.automationBatchDispatchedAt })
      .from(schema.repositorySourceFileVersions)
      .where(inArray(schema.repositorySourceFileVersions.id, [version.versionId]));
    expect(row?.dispatchedAt).toBeInstanceOf(Date);

    const batch = await createUploadWorkflow(scope, "Per sync", { startRun: "batch" });
    await sweepSourceUploadBatches({ organizationId: scope.organizationId, queue });
    expect(await runPayloads(scope, batch.id)).toHaveLength(0);
  });
});

describe("source batches for trying a workflow", () => {
  it("lists the recent batches and builds trigger data for one", async () => {
    const scope = await seedScope();
    const now = Date.now();
    const syncId = `sync-${randomUUID()}`;
    const sync = versionFor(scope, syncId);
    await sync("locales/en/app.json", {
      uploadSurface: "content_sync",
      commitSha: "abc123",
      createdAt: new Date(now - 60_000),
    });
    await sync("locales/en/checkout.json", {
      uploadSurface: "content_sync",
      commitSha: "abc123",
      createdAt: new Date(now - 50_000),
    });
    await sync("docs/guide.md", {
      uploadSurface: "content_sync",
      ingestState: "failed",
      ingestError: "could not parse",
      createdAt: new Date(now - 50_000),
    });
    const alone = await versionFor(scope, null)("alone.json", {
      uploadSurface: "files_page",
      createdAt: new Date(now - 10_000),
    });

    const batches = await listRecentSourceUploadBatches(scope);
    expect(batches).toEqual([
      {
        id: alone.versionId,
        source: "files_page",
        commit: null,
        branch: "main",
        createdAt: new Date(now - 10_000).toISOString(),
        fileCount: 1,
      },
      {
        id: syncId,
        source: "content_sync",
        commit: "abc123",
        branch: "main",
        createdAt: new Date(now - 50_000).toISOString(),
        fileCount: 3,
      },
    ]);

    const everything = await readSourceBatchTriggerData({ ...scope, batchId: syncId });
    expect(everything).toMatchObject({
      batch: {
        id: syncId,
        source: "content_sync",
        commit: "abc123",
        branch: "main",
        startRun: "batch",
        claimId: null,
      },
      count: 2,
      failedFiles: [{ path: "docs/guide.md", reason: "could not parse" }],
    });
    const filtered = await readSourceBatchTriggerData({
      ...scope,
      batchId: syncId,
      trigger: { kind: "trigger.source_upload", pathPatterns: ["**/checkout.json"] },
    });
    expect(filtered?.files.map((file) => file.path)).toEqual(["locales/en/checkout.json"]);

    const single = await readSourceBatchTriggerData({ ...scope, batchId: alone.versionId });
    expect(single?.files.map((file) => file.path)).toEqual(["alone.json"]);
    expect(await readSourceBatchTriggerData({ ...scope, batchId: "no-such-batch" })).toBeNull();
  });

  it("tells a file stored on its own apart as new or updated, and unchanged", async () => {
    const scope = await seedScope();
    const store = versionFor(scope, null);
    await store("app.json", { sourceHash: "same", createdAt: new Date(Date.now() - 60_000) });
    const again = await store("app.json", { sourceHash: "same" });

    const data = await readSourceBatchTriggerData({ ...scope, batchId: again.versionId });
    expect(data).toMatchObject({ count: 1, newCount: 0, changedCount: 1, isNewFile: false });
    const skipped = await readSourceBatchTriggerData({
      ...scope,
      batchId: again.versionId,
      trigger: { kind: "trigger.source_upload", skipUnchanged: true },
    });
    expect(skipped?.count).toBe(0);
  });
});
