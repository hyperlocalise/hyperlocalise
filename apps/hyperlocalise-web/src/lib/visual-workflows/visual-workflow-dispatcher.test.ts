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

const { isAutumnBooleanFeatureEnabledMock } = vi.hoisted(() => ({
  isAutumnBooleanFeatureEnabledMock: vi.fn(async () => true),
}));

vi.mock("@/lib/billing/autumn-boolean-feature-access", () => ({
  isAutumnBooleanFeatureEnabled: isAutumnBooleanFeatureEnabledMock,
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { isErr } from "@/lib/primitives/result/results";

import {
  buildVisualWorkflowGithubIdempotencyKey,
  buildVisualWorkflowSourceUploadIdempotencyKey,
} from "./dispatch/idempotency";
import type {
  VisualNodeConfig,
  VisualWorkflowDefinition,
  VisualWorkflowGithubTriggerEvent,
} from "./schema/types";
import { createVisualWorkflowWebhookToken } from "./dispatch/webhook-token";
import {
  dispatchDueScheduledVisualWorkflows,
  dispatchVisualWorkflowForScheduleAndAdvance,
  dispatchVisualWorkflowForWebhook,
  dispatchVisualWorkflowsForGithubPullRequest,
  dispatchVisualWorkflowsForGithubPush,
  dispatchVisualWorkflowsForSourceUpload,
} from "./visual-workflow-dispatcher";
import { listVisualWorkflowRuns } from "./visual-workflow-runs";
import { dispatchJobChangeEvents } from "@/lib/job-change-events/job-change-event-pump";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import { JOB_CHANGED_RUNS_PER_JOB_LIMIT } from "./visual-workflow-dispatcher";
import {
  createVisualWorkflow,
  getVisualWorkflowById,
  publishVisualWorkflow,
} from "./visual-workflows";
import type { VisualWorkflowRecord } from "./visual-workflow-types";
import { insertWorkFile, insertWorkKey } from "./runtime/work-scope.fixture";

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  isAutumnBooleanFeatureEnabledMock.mockReset();
  isAutumnBooleanFeatureEnabledMock.mockResolvedValue(true);
  await fixture.cleanup();
});

function expectOk<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) {
    throw new Error(`expected ok result, got ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

async function seedOrgScope() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  const { user, organization } = await syncWorkosIdentity(db, identity);
  const numericSuffix = BigInt(`0x${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`)
    .toString()
    .slice(0, 12);

  const projectId = `vw-project-${organization.id.slice(0, 8)}`;
  await db.insert(schema.projects).values({
    id: projectId,
    identifier: uniqueTestProjectIdentifier(),
    organizationId: organization.id,
    createdByUserId: user.id,
    name: "Dispatcher Project",
  });

  const githubInstallationId = `7${numericSuffix}`;
  const githubRepositoryId = `6${numericSuffix}`;
  await db.insert(schema.githubInstallations).values({
    organizationId: organization.id,
    githubInstallationId,
    githubAppId: "123",
    accountLogin: "hyperlocalise",
    accountType: "Organization",
  });

  const [repository] = await db
    .insert(schema.githubInstallationRepositories)
    .values({
      organizationId: organization.id,
      githubInstallationId,
      githubRepositoryId,
      owner: "hyperlocalise",
      name: "web",
      fullName: "hyperlocalise/web",
      private: false,
      archived: false,
      defaultBranch: "main",
      enabled: true,
    })
    .returning();

  if (!repository) {
    throw new Error("failed to seed github repository");
  }

  return {
    organizationId: organization.id,
    userId: user.id,
    projectId,
    repositoryId: repository.id,
  };
}

function scheduledDefinition(name = "Scheduled ping"): VisualWorkflowDefinition {
  return {
    schemaVersion: 2,
    name,
    nodes: [
      {
        id: "t",
        type: "trigger.scheduled",
        config: {
          kind: "trigger.scheduled",
          schedule: { cadence: "daily", hourUtc: 9, timezone: "UTC" },
        },
      },
    ],
    edges: [],
    editor: { positions: {} },
  };
}

function githubDefinition(
  repositoryId: string,
  input?: {
    name?: string;
    branches?: string[];
    events?: VisualWorkflowGithubTriggerEvent[];
  },
): VisualWorkflowDefinition {
  return {
    schemaVersion: 2,
    name: input?.name ?? "GitHub ping",
    nodes: [
      {
        id: "t",
        type: "trigger.github",
        config: {
          kind: "trigger.github",
          githubInstallationRepositoryId: repositoryId,
          branches: input?.branches ?? ["main"],
          events: input?.events ?? ["push"],
        },
      },
    ],
    edges: [],
    editor: { positions: {} },
  };
}

function sourceUploadDefinition(
  projectId?: string,
  name = "Source upload ping",
): VisualWorkflowDefinition {
  return {
    schemaVersion: 2,
    name,
    nodes: [
      {
        id: "t",
        type: "trigger.source_upload",
        config: projectId
          ? { kind: "trigger.source_upload", projectId }
          : { kind: "trigger.source_upload" },
      },
    ],
    edges: [],
    editor: { positions: {} },
  };
}

async function createActiveWorkflow(input: {
  organizationId: string;
  authorUserId: string;
  name: string;
  definition: VisualWorkflowDefinition;
  projectId?: string;
}): Promise<VisualWorkflowRecord> {
  const created = await createVisualWorkflow({
    organizationId: input.organizationId,
    authorUserId: input.authorUserId,
    projectId: input.projectId,
    name: input.name,
    definition: input.definition,
    status: "active",
  });
  if (isErr(created)) {
    throw new Error(`failed to create visual workflow: ${JSON.stringify(created.error)}`);
  }
  const published = await publishVisualWorkflow({
    organizationId: input.organizationId,
    visualWorkflowId: created.value.id,
    expectedRevision: created.value.revision,
  });
  if (isErr(published)) throw new Error(published.error.code);
  return published.value;
}

function webhookDefinition(name = "Webhook ping"): VisualWorkflowDefinition {
  return {
    schemaVersion: 2,
    name,
    nodes: [
      {
        id: "t",
        type: "trigger.webhook",
        config: { kind: "trigger.webhook", tokenVersion: 1 },
      },
    ],
    edges: [],
    editor: { positions: {} },
  };
}

function trackingQueue() {
  const enqueued: Array<{
    visualWorkflowRunId: string;
    visualWorkflowId: string;
    organizationId: string;
  }> = [];
  const queue = {
    async enqueue(event: {
      visualWorkflowRunId: string;
      visualWorkflowId: string;
      organizationId: string;
    }) {
      enqueued.push(event);
      return { ids: [`visual-${enqueued.length}`] };
    },
  };
  return { queue, enqueued };
}

describe("visual workflow dispatcher", () => {
  it("dispatches matching GitHub pushes idempotently and skips non-matches", async () => {
    const scope = await seedOrgScope();
    const matching = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Push matcher",
      definition: githubDefinition(scope.repositoryId, { branches: ["main"], events: ["push"] }),
    });
    await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Other branch",
      definition: githubDefinition(scope.repositoryId, {
        name: "Other branch",
        branches: ["develop"],
        events: ["push"],
      }),
    });
    await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "PR only",
      definition: githubDefinition(scope.repositoryId, {
        name: "PR only",
        events: ["pull_request"],
      }),
    });

    const { queue, enqueued } = trackingQueue();
    const first = await dispatchVisualWorkflowsForGithubPush({
      deliveryId: "delivery-vw-push-1",
      organizationId: scope.organizationId,
      githubInstallationRepositoryId: scope.repositoryId,
      branch: "main",
      commitBefore: "aaa111",
      commitAfter: "bbb222",
      queue,
    });
    const second = await dispatchVisualWorkflowsForGithubPush({
      deliveryId: "delivery-vw-push-1",
      organizationId: scope.organizationId,
      githubInstallationRepositoryId: scope.repositoryId,
      branch: "main",
      commitBefore: "aaa111",
      commitAfter: "bbb222",
      queue,
    });

    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      outcome: "enqueued",
      inserted: true,
      enqueued: true,
      scheduleSlotCommitted: true,
    });
    expect(second).toHaveLength(1);
    expect(second[0]).toMatchObject({
      outcome: "enqueued",
      runId: first[0]?.runId,
      inserted: false,
      enqueued: false,
      scheduleSlotCommitted: true,
    });
    expect(enqueued).toHaveLength(1);

    const runs = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: matching.id,
      limit: 10,
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.idempotencyKey).toBe(
      buildVisualWorkflowGithubIdempotencyKey({
        visualWorkflowId: matching.id,
        definitionVersion: matching.definitionVersion,
        githubDeliveryId: "delivery-vw-push-1",
      }),
    );
    expect(runs[0]?.inputSnapshot).toMatchObject({
      githubDeliveryId: "delivery-vw-push-1",
      pushBranch: "main",
      commitBefore: "aaa111",
      commitAfter: "bbb222",
    });
  });

  it("dispatches matching GitHub pull requests with PR snapshot fields", async () => {
    const scope = await seedOrgScope();
    const matching = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "PR matcher",
      definition: githubDefinition(scope.repositoryId, {
        events: ["pull_request"],
        branches: ["main"],
      }),
    });
    await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Push only",
      definition: githubDefinition(scope.repositoryId, { events: ["push"] }),
    });

    const { queue, enqueued } = trackingQueue();
    const results = await dispatchVisualWorkflowsForGithubPullRequest({
      deliveryId: "delivery-vw-pr-1",
      organizationId: scope.organizationId,
      githubInstallationRepositoryId: scope.repositoryId,
      action: "opened",
      pullRequestNumber: 42,
      pullRequestUrl: "https://github.com/hyperlocalise/web/pull/42",
      baseBranch: "main",
      headBranch: "feature/locale",
      commitBefore: "ccc333",
      commitAfter: "ddd444",
      queue,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.outcome).toBe("enqueued");
    expect(enqueued).toHaveLength(1);

    const runs = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: matching.id,
      limit: 10,
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.inputSnapshot).toMatchObject({
      githubDeliveryId: "delivery-vw-pr-1",
      githubEvent: "pull_request",
      githubAction: "opened",
      pullRequestNumber: 42,
      pullRequestUrl: "https://github.com/hyperlocalise/web/pull/42",
      baseBranch: "main",
      headBranch: "feature/locale",
      pushBranch: "main",
      commitBefore: "ccc333",
      commitAfter: "ddd444",
    });
  });

  it("advances scheduled nextRunAt only after the schedule slot is committed", async () => {
    const scope = await seedOrgScope();
    const scheduledRunAt = new Date("2026-06-01T09:00:00.000Z");
    const workflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Daily schedule",
      definition: scheduledDefinition(),
    });

    await db
      .update(schema.visualWorkflows)
      .set({ nextRunAt: scheduledRunAt })
      .where(eq(schema.visualWorkflows.id, workflow.id));

    const before = await getVisualWorkflowById({
      organizationId: scope.organizationId,
      visualWorkflowId: workflow.id,
    });
    expect(before?.nextRunAt).toBe(scheduledRunAt.toISOString());

    const { queue, enqueued } = trackingQueue();
    const first = await dispatchVisualWorkflowForScheduleAndAdvance({
      workflow: { ...workflow, nextRunAt: scheduledRunAt.toISOString() },
      scheduledRunAt,
      completedAt: scheduledRunAt,
      queue,
    });

    expect(first).toMatchObject({
      outcome: "enqueued",
      inserted: true,
      enqueued: true,
      scheduleSlotCommitted: true,
    });
    expect(enqueued).toHaveLength(1);

    const afterSuccess = await getVisualWorkflowById({
      organizationId: scope.organizationId,
      visualWorkflowId: workflow.id,
    });
    expect(afterSuccess?.nextRunAt).not.toBe(scheduledRunAt.toISOString());
    expect(afterSuccess?.nextRunAt).toBeTruthy();

    const failingWorkflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Failing schedule",
      definition: scheduledDefinition("Failing schedule"),
    });
    const failingSlot = new Date("2026-06-02T09:00:00.000Z");
    await db
      .update(schema.visualWorkflows)
      .set({ nextRunAt: failingSlot })
      .where(eq(schema.visualWorkflows.id, failingWorkflow.id));

    const failingQueue = {
      async enqueue() {
        throw new Error("queue_unavailable");
      },
    };

    await expect(
      dispatchVisualWorkflowForScheduleAndAdvance({
        workflow: { ...failingWorkflow, nextRunAt: failingSlot.toISOString() },
        scheduledRunAt: failingSlot,
        completedAt: failingSlot,
        queue: failingQueue,
      }),
    ).rejects.toThrow("queue_unavailable");

    const afterFailure = await getVisualWorkflowById({
      organizationId: scope.organizationId,
      visualWorkflowId: failingWorkflow.id,
    });
    expect(afterFailure?.nextRunAt).toBe(failingSlot.toISOString());
  });

  it("skips inactive workflows for schedule dispatch", async () => {
    const scope = await seedOrgScope();
    const draft = expectOk(
      await createVisualWorkflow({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Draft schedule",
        definition: scheduledDefinition("Draft schedule"),
        status: "draft",
      }),
    );

    const { queue, enqueued } = trackingQueue();
    const result = await dispatchVisualWorkflowForScheduleAndAdvance({
      workflow: draft,
      scheduledRunAt: new Date("2026-06-01T09:00:00.000Z"),
      queue,
    });

    expect(result).toEqual({
      outcome: "skipped",
      runId: "",
      inserted: false,
      enqueued: false,
      scheduleSlotCommitted: false,
      skipReason: "workflow_not_active",
    });
    expect(enqueued).toHaveLength(0);
  });

  it("dispatches source uploads idempotently and filters by project", async () => {
    const scope = await seedOrgScope();
    const otherProjectId = `vw-other-${scope.organizationId.slice(0, 8)}`;
    await db.insert(schema.projects).values({
      id: otherProjectId,
      identifier: uniqueTestProjectIdentifier("other"),
      organizationId: scope.organizationId,
      createdByUserId: scope.userId,
      name: "Other Project",
    });

    const matching = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Matching upload",
      definition: sourceUploadDefinition(scope.projectId, "Matching upload"),
      projectId: scope.projectId,
    });
    await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Other project upload",
      definition: sourceUploadDefinition(otherProjectId, "Other project upload"),
      projectId: otherProjectId,
    });

    const { queue, enqueued } = trackingQueue();
    const first = await dispatchVisualWorkflowsForSourceUpload({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileId: "source-file-1",
      queue,
    });
    const duplicate = await dispatchVisualWorkflowsForSourceUpload({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileId: "source-file-1",
      queue,
    });

    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      outcome: "enqueued",
      inserted: true,
      enqueued: true,
    });
    expect(duplicate).toHaveLength(1);
    expect(duplicate[0]).toMatchObject({
      outcome: "enqueued",
      runId: first[0]?.runId,
      inserted: false,
      enqueued: false,
    });
    expect(enqueued).toHaveLength(1);

    const runs = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: matching.id,
      limit: 10,
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.idempotencyKey).toBe(
      buildVisualWorkflowSourceUploadIdempotencyKey({
        visualWorkflowId: matching.id,
        definitionVersion: matching.definitionVersion,
        sourceFileId: "source-file-1",
      }),
    );
    expect(runs[0]?.inputSnapshot).toMatchObject({
      projectId: scope.projectId,
      sourceFileId: "source-file-1",
    });
  });

  it("starts source upload workflows only for matching paths and, when asked, new files", async () => {
    const scope = await seedOrgScope();
    await db
      .update(schema.projects)
      .set({ sourceLocale: "en-US", targetLocales: ["fr-FR", "de-DE"] })
      .where(eq(schema.projects.id, scope.projectId));
    const withTrigger = (
      name: string,
      config: Partial<Extract<VisualNodeConfig, { kind: "trigger.source_upload" }>>,
    ): VisualWorkflowDefinition => ({
      ...sourceUploadDefinition(scope.projectId, name),
      nodes: [
        {
          id: "t",
          type: "trigger.source_upload",
          config: { kind: "trigger.source_upload", projectId: scope.projectId, ...config },
        },
      ],
    });
    const jsonOnly = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "JSON only",
      definition: withTrigger("JSON only", { pathPatterns: ["locales/en/**/*.json"] }),
      projectId: scope.projectId,
    });
    const newOnly = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "New files only",
      definition: withTrigger("New files only", { uploads: "new" }),
      projectId: scope.projectId,
    });

    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        sourcePath: "locales/en/app.json",
      })
      .returning({ id: schema.repositorySourceFiles.id });
    const upload = async (createdAt: Date) => {
      const storedFileId = `file_${randomUUID()}`;
      await db.insert(schema.storedFiles).values({
        id: storedFileId,
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        role: "source",
        sourceKind: "repository_file",
        storageProvider: "vercel_blob",
        storageKey: `sources/${storedFileId}/app.json`,
        storageUrl: `https://example.com/${storedFileId}/app.json`,
        downloadUrl: `https://example.com/${storedFileId}/app.json?download=1`,
        filename: "app.json",
        contentType: "application/json",
        byteSize: 2,
        sha256: "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
        metadata: {},
      });
      const [version] = await db
        .insert(schema.repositorySourceFileVersions)
        .values({
          repositorySourceFileId: sourceFile!.id,
          organizationId: scope.organizationId,
          projectId: scope.projectId,
          sourcePath: "locales/en/app.json",
          storedFileId,
          createdAt,
        })
        .returning({ id: schema.repositorySourceFileVersions.id });
      return { storedFileId, versionId: version!.id };
    };

    const { queue } = trackingQueue();
    const first = await upload(new Date("2026-06-01T09:00:00.000Z"));
    const firstResults = await dispatchVisualWorkflowsForSourceUpload({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileId: first.storedFileId,
      sourceFileVersionId: first.versionId,
      sourcePath: "locales/en/app.json",
      queue,
    });
    expect(firstResults).toHaveLength(2);

    const second = await upload(new Date("2026-06-02T09:00:00.000Z"));
    const updateResults = await dispatchVisualWorkflowsForSourceUpload({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileId: second.storedFileId,
      sourceFileVersionId: second.versionId,
      sourcePath: "locales/en/app.json",
      queue,
    });
    // The update starts the JSON workflow again, but not the one for new files only.
    expect(updateResults).toHaveLength(1);

    const otherPath = await dispatchVisualWorkflowsForSourceUpload({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
      sourceFileId: "source-file-docs",
      sourcePath: "docs/readme.md",
      queue,
    });
    expect(otherPath).toHaveLength(1);

    const jsonRuns = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: jsonOnly.id,
      limit: 10,
    });
    expect(jsonRuns).toHaveLength(2);
    expect(jsonRuns.map((run) => run.inputSnapshot)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceFileId: first.storedFileId,
          sourcePath: "locales/en/app.json",
          fileName: "app.json",
          fileExtension: "json",
          branchName: "main",
          isNewFile: true,
          sourceLocale: "en-US",
          targetLocales: ["fr-FR", "de-DE"],
        }),
        expect.objectContaining({ sourceFileId: second.storedFileId, isNewFile: false }),
      ]),
    );
    const newRuns = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: newOnly.id,
      limit: 10,
    });
    expect(newRuns.map((run) => run.inputSnapshot.sourceFileId)).toEqual(
      expect.arrayContaining([first.storedFileId, "source-file-docs"]),
    );
    expect(newRuns).toHaveLength(2);
  });

  it("isolates per-workflow enqueue failures during GitHub push dispatch", async () => {
    const scope = await seedOrgScope();
    const firstWorkflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "First push",
      definition: githubDefinition(scope.repositoryId, { name: "First push" }),
    });
    const secondWorkflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Second push",
      definition: githubDefinition(scope.repositoryId, { name: "Second push" }),
    });

    let enqueueCalls = 0;
    const enqueued: string[] = [];
    const queue = {
      async enqueue(event: { visualWorkflowRunId: string; visualWorkflowId: string }) {
        enqueueCalls += 1;
        if (enqueueCalls === 1) {
          throw new Error("transient_queue_error");
        }
        enqueued.push(event.visualWorkflowId);
        return { ids: [`visual-${enqueueCalls}`] };
      },
    };

    const results = await dispatchVisualWorkflowsForGithubPush({
      deliveryId: "delivery-vw-isolate-1",
      organizationId: scope.organizationId,
      githubInstallationRepositoryId: scope.repositoryId,
      branch: "main",
      commitBefore: "eee555",
      commitAfter: "fff666",
      queue,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.outcome).toBe("enqueued");
    expect(results[0]?.enqueued).toBe(true);
    expect(enqueued).toHaveLength(1);
    expect([firstWorkflow.id, secondWorkflow.id]).toContain(enqueued[0]);

    const firstRuns = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: firstWorkflow.id,
      limit: 10,
    });
    const secondRuns = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: secondWorkflow.id,
      limit: 10,
    });
    // Both workflows insert a run; only the successful enqueue keeps the marker.
    expect(firstRuns.length + secondRuns.length).toBe(2);
    expect(
      [...firstRuns, ...secondRuns].filter(
        (run) => typeof run.outputSummary.executionEnqueuedAt === "string",
      ),
    ).toHaveLength(1);
  });

  it("dispatches due scheduled workflows and continues after one failure", async () => {
    const scope = await seedOrgScope();
    const dueAt = new Date("2026-07-01T09:00:00.000Z");
    const now = new Date("2026-07-01T09:05:00.000Z");

    const okWorkflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Due ok",
      definition: scheduledDefinition("Due ok"),
    });
    const failWorkflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Due fail",
      definition: scheduledDefinition("Due fail"),
    });

    await db
      .update(schema.visualWorkflows)
      .set({ nextRunAt: dueAt })
      .where(eq(schema.visualWorkflows.id, okWorkflow.id));
    await db
      .update(schema.visualWorkflows)
      .set({ nextRunAt: dueAt })
      .where(eq(schema.visualWorkflows.id, failWorkflow.id));

    const queue = {
      async enqueue(event: { visualWorkflowId: string }) {
        if (event.visualWorkflowId === failWorkflow.id) {
          throw new Error("scheduled_queue_down");
        }
        return { ids: ["visual-due-ok"] };
      },
    };

    const results = await dispatchDueScheduledVisualWorkflows({
      now,
      limit: 50,
      queue,
    });

    expect(results.some((result) => result.outcome === "enqueued" && result.enqueued)).toBe(true);

    const okRuns = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: okWorkflow.id,
      limit: 10,
    });
    const failRuns = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: failWorkflow.id,
      limit: 10,
    });
    expect(okRuns).toHaveLength(1);
    expect(okRuns[0]?.outputSummary.executionEnqueuedAt).toEqual(expect.any(String));
    expect(failRuns).toHaveLength(1);
    expect(failRuns[0]?.outputSummary.executionEnqueuedAt).toBeUndefined();

    const okAfter = await getVisualWorkflowById({
      organizationId: scope.organizationId,
      visualWorkflowId: okWorkflow.id,
    });
    const failAfter = await getVisualWorkflowById({
      organizationId: scope.organizationId,
      visualWorkflowId: failWorkflow.id,
    });

    expect(okAfter?.nextRunAt).not.toBe(dueAt.toISOString());
    expect(failAfter?.nextRunAt).toBe(dueAt.toISOString());
  });

  it("starts a webhook run once per delivery and rejects a bad token", async () => {
    const scope = await seedOrgScope();
    const workflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Inbound webhook",
      definition: webhookDefinition(),
    });
    const token = createVisualWorkflowWebhookToken({
      visualWorkflowId: workflow.id,
      tokenVersion: 1,
    });
    const { queue, enqueued } = trackingQueue();

    const first = await dispatchVisualWorkflowForWebhook({
      visualWorkflowId: workflow.id,
      token,
      deliveryId: "delivery-1",
      body: { event: "issue.opened" },
      query: { ref: "12" },
      queue,
    });
    const replay = await dispatchVisualWorkflowForWebhook({
      visualWorkflowId: workflow.id,
      token,
      deliveryId: "delivery-1",
      body: { event: "issue.opened" },
      query: { ref: "12" },
      queue,
    });

    expect(first).toMatchObject({ outcome: "enqueued", inserted: true });
    expect(replay).toMatchObject({ outcome: "enqueued", inserted: false });
    expect(enqueued).toHaveLength(1);

    const runs = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: workflow.id,
      limit: 10,
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.inputSnapshot).toEqual(
      expect.objectContaining({
        body: { event: "issue.opened" },
        query: { ref: "12" },
        deliveryId: "delivery-1",
      }),
    );

    await expect(
      dispatchVisualWorkflowForWebhook({
        visualWorkflowId: workflow.id,
        token: `${token}x`,
        deliveryId: "delivery-2",
        body: null,
        query: {},
        queue,
      }),
    ).resolves.toEqual({ outcome: "unauthorized" });
  });

  it("hides a webhook that is not published or whose plan does not include workflows", async () => {
    const scope = await seedOrgScope();
    const githubWorkflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Not a webhook",
      definition: githubDefinition(scope.repositoryId),
    });
    const webhookWorkflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Gated webhook",
      definition: webhookDefinition("Gated webhook"),
    });
    const token = createVisualWorkflowWebhookToken({
      visualWorkflowId: webhookWorkflow.id,
      tokenVersion: 1,
    });

    await expect(
      dispatchVisualWorkflowForWebhook({
        visualWorkflowId: githubWorkflow.id,
        token,
        deliveryId: "delivery-gh",
        body: null,
        query: {},
      }),
    ).resolves.toEqual({ outcome: "not_found" });

    isAutumnBooleanFeatureEnabledMock.mockResolvedValueOnce(false);
    await expect(
      dispatchVisualWorkflowForWebhook({
        visualWorkflowId: webhookWorkflow.id,
        token,
        deliveryId: "delivery-gated",
        body: null,
        query: {},
      }),
    ).resolves.toEqual({ outcome: "feature_unavailable" });
  });
});

describe("job changed visual workflow dispatch", () => {
  function jobChangedDefinition(name: string, toStatuses?: ("succeeded" | "failed")[]) {
    return {
      schemaVersion: 2,
      name,
      nodes: [
        {
          id: "t",
          type: "trigger.job_changed",
          config: { kind: "trigger.job_changed", eventTypes: ["job.status_changed"], toStatuses },
        },
      ],
      edges: [],
      editor: { positions: {} },
    } satisfies VisualWorkflowDefinition;
  }

  async function insertJob(scope: { organizationId: string; projectId: string }) {
    const jobId = `job_${crypto.randomUUID()}`;
    await insertJobs(db, {
      values: {
        id: jobId,
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        kind: "translation",
        status: "running",
        inputPayload: {},
      },
    });
    return jobId;
  }

  it("starts matching workflows once per job change", async () => {
    const scope = await seedOrgScope();
    const onSuccess = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "On success",
      definition: jobChangedDefinition("On success", ["succeeded"]),
    });
    const onFailure = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "On failure",
      definition: jobChangedDefinition("On failure", ["failed"]),
    });
    const jobId = await insertJob(scope);
    await updateJobs(db, { set: { status: "succeeded" }, where: eq(schema.jobs.id, jobId) });

    const { queue, enqueued } = trackingQueue();
    const result = await dispatchJobChangeEvents({ organizationId: scope.organizationId, queue });
    expect(result).toMatchObject({ claimed: 2, dispatched: 2, workflowRuns: 1 });
    expect(enqueued.map((event) => event.visualWorkflowId)).toEqual([onSuccess.id]);

    const runs = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: onSuccess.id,
      limit: 10,
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.triggerSource).toBe("job_changed");
    expect(runs[0]?.inputSnapshot).toMatchObject({
      jobId,
      projectId: scope.projectId,
      jobKind: "translation",
      status: "succeeded",
      previousStatus: "running",
      eventType: "job.status_changed",
    });
    expect(
      await listVisualWorkflowRuns({
        organizationId: scope.organizationId,
        visualWorkflowId: onFailure.id,
        limit: 10,
      }),
    ).toHaveLength(0);
  });

  it("starts a Post-edit or Proofread workflow only for that kind, and passes on the task", async () => {
    const scope = await seedOrgScope();
    const definition = (name: string, jobKind: "post_edit" | "proofread") => ({
      ...jobChangedDefinition(name, ["succeeded"]),
      nodes: [
        {
          id: "t",
          type: "trigger.job_changed" as const,
          config: {
            kind: "trigger.job_changed" as const,
            toStatuses: ["succeeded" as const],
            jobKinds: [jobKind],
          },
        },
      ],
    });
    const onPostEdit = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "On post-edit",
      definition: definition("On post-edit", "post_edit"),
    });
    const onProofread = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "On proofread",
      definition: definition("On proofread", "proofread"),
    });
    const dueAt = new Date("2026-12-01T09:00:00.000Z");
    const taskId = `job_${crypto.randomUUID()}`;
    const agentJobId = await insertJob(scope);
    await insertJobs(db, {
      values: {
        id: taskId,
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        ownerUserId: scope.userId,
        assigneeType: "user",
        dueAt,
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: {
          sourceFileId: "file_1",
          targetLocales: ["fr-FR", "de-DE"],
          metadata: { workflowTaskStep: "edit" },
        },
      },
    });
    // Every other proofread job counts as Proofread: a task made in the app stores no step,
    // and a task mirrored from a provider or a job given to the agent is no task for people.
    const proofreadTask = { kind: "proofread", status: "waiting_for_review" } as const;
    const [plainTaskId, mirroredTaskId, agentTaskId] = [0, 1, 2].map(
      () => `job_${crypto.randomUUID()}`,
    );
    await insertJobs(db, {
      values: [plainTaskId, mirroredTaskId, agentTaskId].map((id) => ({
        id,
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        ...proofreadTask,
        assigneeType: id === agentTaskId ? ("agent" as const) : null,
        inputPayload: {},
      })),
    });
    await db.insert(schema.externalJobDetails).values({
      jobId: mirroredTaskId!,
      organizationId: scope.organizationId,
      providerKind: "crowdin",
      externalJobId: `task_${crypto.randomUUID()}`,
      externalTaskId: `task_${crypto.randomUUID()}`,
      externalStatus: "open",
    });
    const changed = [taskId, agentJobId, plainTaskId!, mirroredTaskId!, agentTaskId!];
    await updateJobs(db, { set: { status: "succeeded" }, where: inArray(schema.jobs.id, changed) });

    const { queue, enqueued } = trackingQueue();
    const result = await dispatchJobChangeEvents({ organizationId: scope.organizationId, queue });
    expect(result).toMatchObject({ claimed: 10, dispatched: 10, workflowRuns: 4 });
    expect(enqueued.map((event) => event.visualWorkflowId).sort()).toEqual(
      [onPostEdit.id, onProofread.id, onProofread.id, onProofread.id].sort(),
    );

    const [run] = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: onPostEdit.id,
      limit: 10,
    });
    const [owner] = await db
      .select({ workosUserId: schema.users.workosUserId })
      .from(schema.users)
      .where(eq(schema.users.id, scope.userId));
    expect(run?.inputSnapshot).toMatchObject({
      jobId: taskId,
      jobKind: "proofread",
      taskStep: "edit",
      sourceFileId: "file_1",
      targetLocales: ["fr-FR", "de-DE"],
      assigneeId: owner?.workosUserId,
      dueAt: dueAt.toISOString(),
    });
    const proofreadRuns = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: onProofread.id,
      limit: 10,
    });
    const proofreadSnapshots = new Map(
      proofreadRuns.map((proofreadRun) => [
        (proofreadRun.inputSnapshot as { jobId: string }).jobId,
        proofreadRun.inputSnapshot as { taskStep?: string },
      ]),
    );
    expect([...proofreadSnapshots.keys()].sort()).toEqual(
      [plainTaskId, mirroredTaskId, agentTaskId].sort(),
    );
    // Only the task for people has a step to pass on.
    expect(proofreadSnapshots.get(plainTaskId!)?.taskStep).toBe("proofread");
    expect(proofreadSnapshots.get(mirroredTaskId!)).not.toHaveProperty("taskStep");
    expect(proofreadSnapshots.get(agentTaskId!)).not.toHaveProperty("taskStep");
  });

  it("gives the files of a finished task on several files, so a next step can cover them", async () => {
    const scope = await seedOrgScope();
    const workflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Review done",
      definition: jobChangedDefinition("Review done", ["succeeded"]),
    });
    const project = { id: scope.projectId, organizationId: scope.organizationId };
    const home = await insertWorkFile(project, "locales/home.json");
    const checkout = await insertWorkFile(project, "locales/checkout.json");
    const other = await insertWorkFile(project, "locales/other.json");
    const taskKeyIds = [
      await insertWorkKey(project, home, "home.title"),
      await insertWorkKey(project, home, "home.body"),
      await insertWorkKey(project, checkout, "checkout.pay"),
    ];
    await insertWorkKey(project, other, "other.title");
    // home.json was uploaded again since: a next step works on what the project has now.
    const newerHome = await insertWorkFile(project, "locales/home.json", { versionOf: home });
    const taskId = `job_${crypto.randomUUID()}`;
    await insertJobs(db, {
      values: {
        id: taskId,
        organizationId: scope.organizationId,
        projectId: scope.projectId,
        assigneeType: "user",
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: { targetLocales: ["fr-FR"], metadata: { workflowTaskStep: "edit" } },
      },
    });
    await db.insert(schema.translationJobDetails).values({ jobId: taskId, type: "keys" });
    await db
      .insert(schema.translationJobKeys)
      .values(taskKeyIds.map((translationKeyId) => ({ jobId: taskId, translationKeyId })));
    await updateJobs(db, { set: { status: "succeeded" }, where: eq(schema.jobs.id, taskId) });

    const { queue } = trackingQueue();
    await dispatchJobChangeEvents({ organizationId: scope.organizationId, queue });
    const [run] = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: workflow.id,
      limit: 10,
    });
    expect(run?.inputSnapshot).toMatchObject({
      jobId: taskId,
      targetLocales: ["fr-FR"],
      sourceFileId: checkout.sourceFileId,
      files: [
        { sourceFileId: checkout.sourceFileId, path: "locales/checkout.json" },
        { sourceFileId: newerHome.sourceFileId, path: "locales/home.json" },
      ],
    });
    expect(JSON.stringify(run?.inputSnapshot)).not.toContain(other.sourceFileId);
  });

  it("leaves out what a job does not have", async () => {
    const scope = await seedOrgScope();
    const workflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Any success",
      definition: jobChangedDefinition("Any success", ["succeeded"]),
    });
    const jobId = await insertJob(scope);
    await updateJobs(db, { set: { status: "succeeded" }, where: eq(schema.jobs.id, jobId) });

    const { queue } = trackingQueue();
    await dispatchJobChangeEvents({ organizationId: scope.organizationId, queue });
    const [run] = await listVisualWorkflowRuns({
      organizationId: scope.organizationId,
      visualWorkflowId: workflow.id,
      limit: 10,
    });
    expect(run?.inputSnapshot).toMatchObject({ jobId, status: "succeeded" });
    for (const name of ["taskStep", "sourceFileId", "targetLocales", "assigneeId", "dueAt"]) {
      expect(run?.inputSnapshot).not.toHaveProperty(name);
    }
  });

  it("stops a workflow that keeps re-triggering itself on one job", async () => {
    const scope = await seedOrgScope();
    const workflow = await createActiveWorkflow({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Flip flop",
      definition: jobChangedDefinition("Flip flop"),
    });
    const jobId = await insertJob(scope);
    for (let index = 0; index <= JOB_CHANGED_RUNS_PER_JOB_LIMIT; index += 1) {
      await updateJobs(db, {
        set: { status: index % 2 === 0 ? "queued" : "running" },
        where: eq(schema.jobs.id, jobId),
      });
    }

    const { queue } = trackingQueue();
    const result = await dispatchJobChangeEvents({ organizationId: scope.organizationId, queue });
    expect(result.workflowRuns).toBe(JOB_CHANGED_RUNS_PER_JOB_LIMIT);
    expect(result.dispatched).toBe(result.claimed);
    expect(
      await listVisualWorkflowRuns({
        organizationId: scope.organizationId,
        visualWorkflowId: workflow.id,
        limit: 50,
      }),
    ).toHaveLength(JOB_CHANGED_RUNS_PER_JOB_LIMIT);
  });
});
