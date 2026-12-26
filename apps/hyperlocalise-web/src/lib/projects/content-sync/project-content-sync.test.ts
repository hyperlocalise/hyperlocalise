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

const { executeContentSyncConfigMock } = vi.hoisted(() => ({
  executeContentSyncConfigMock: vi.fn(),
}));

vi.mock("@/lib/agents/content-sync/execute-content-sync", () => ({
  executeContentSyncConfig: executeContentSyncConfigMock,
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { ContentSyncConfig } from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";
import { ok, err } from "@/lib/primitives/result/results";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";

import {
  claimProjectContentSyncRun,
  deleteProjectContentSync,
  executeProjectContentSyncRun,
  failProjectContentSyncRun,
  followingScheduledContentSyncRunAt,
  latestContentSyncRuns,
  listProjectContentSyncRuns,
  listProjectContentSyncs,
  runDueProjectContentSyncs,
  saveProjectContentSync,
  STALE_CONTENT_SYNC_RUN_MS,
  startContentfulPublishContentSyncs,
  startGithubPushContentSyncs,
  startProjectContentSyncRun,
  startWaitingProjectContentSyncRun,
} from "./project-content-sync";

const authFixture = createAuthTestFixture();

const HOUR_MS = 60 * 60 * 1000;

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await authFixture.cleanup();
});

async function mustSave(input: Parameters<typeof saveProjectContentSync>[0]) {
  const saved = await saveProjectContentSync(input);
  if (!saved.ok) {
    throw new Error(`expected the sync to be saved: ${saved.error.code}`);
  }
  return saved.value;
}

async function createSync(input: { schedule?: "manual" | "hourly" | "daily"; now?: Date } = {}) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Sync project",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  const sync = await mustSave({
    organizationId: organization.id,
    projectId: project!.id,
    syncConfig: {
      provider: "github",
      connectionId: randomUUID(),
      resourceKey: "acme/web",
      providerFolder: "locales",
      projectFolder: "github/acme/web",
      pathTemplate: "{{locale}}.json",
    },
    schedule: input.schedule ?? "manual",
    userId: user.id,
    now: input.now,
  });
  return { organization, user, project: project!, sync };
}

function recordingQueue() {
  const enqueue = vi.fn(async () => ({ ids: ["queued"] }));
  return { enqueue, queue: { enqueue } satisfies ProjectContentSyncQueue };
}

async function readRun(runId: string) {
  const [run] = await db
    .select()
    .from(schema.projectContentSyncRuns)
    .where(eq(schema.projectContentSyncRuns.id, runId));
  return run!;
}

describe("project content sync settings", () => {
  it("keeps the next scheduled time when only the folders change", async () => {
    const now = new Date("2026-11-04T00:00:00.000Z");
    const { organization, project, user, sync } = await createSync({ schedule: "hourly", now });
    expect(sync.nextRunAt?.toISOString()).toBe("2026-11-04T01:00:00.000Z");

    const later = new Date(now.getTime() + 10 * 60 * 1000);
    const resaved = await mustSave({
      organizationId: organization.id,
      projectId: project.id,
      syncId: sync.id,
      syncConfig: { ...(sync.syncConfig as ContentSyncConfig), providerFolder: "i18n" },
      schedule: "hourly",
      userId: user.id,
      now: later,
    });
    expect(resaved.id).toBe(sync.id);
    expect(resaved.nextRunAt?.toISOString()).toBe("2026-11-04T01:00:00.000Z");

    const daily = await mustSave({
      organizationId: organization.id,
      projectId: project.id,
      syncId: sync.id,
      syncConfig: sync.syncConfig as ContentSyncConfig,
      schedule: "daily",
      userId: user.id,
      now: later,
    });
    expect(daily.nextRunAt?.toISOString()).toBe("2026-11-05T00:10:00.000Z");

    const manual = await mustSave({
      organizationId: organization.id,
      projectId: project.id,
      syncId: sync.id,
      syncConfig: sync.syncConfig as ContentSyncConfig,
      schedule: "manual",
      userId: user.id,
      now: later,
    });
    expect(manual.nextRunAt).toBeNull();
  });

  it("keeps several syncs with folders of their own", async () => {
    const { organization, project, user, sync } = await createSync();
    const base = sync.syncConfig as ContentSyncConfig;
    const add = (config: Partial<ContentSyncConfig>, syncId?: string) =>
      saveProjectContentSync({
        organizationId: organization.id,
        projectId: project.id,
        syncId,
        syncConfig: { ...base, ...config },
        schedule: "manual",
        userId: user.id,
      });

    const ios = await add({ connectionId: randomUUID(), projectFolder: "ios" });
    expect(ios.ok).toBe(true);
    for (const projectFolder of ["ios", "ios/app", "github/acme", "github/acme/web/"]) {
      expect(await add({ connectionId: randomUUID(), projectFolder })).toMatchObject({
        ok: false,
        error: { code: "content_sync_folder_taken", resourceKey: "acme/web" },
      });
    }
    // A folder that only begins with the same letters is another folder.
    expect(await add({ connectionId: randomUUID(), projectFolder: "ios-watch" })).toMatchObject({
      ok: true,
    });
    // The same files would go back in two pull requests; another branch has files of its own.
    expect(await add({ projectFolder: "copy" })).toMatchObject({
      ok: false,
      error: { code: "content_sync_repository_taken" },
    });
    expect(await add({ projectFolder: "copy", branch: "release" })).toMatchObject({ ok: true });

    // A sync isn't in its own way, and changing one leaves the others as they are.
    expect(await add({ providerFolder: "i18n" }, sync.id)).toMatchObject({ ok: true });
    expect(await add({ projectFolder: "ios" }, sync.id)).toMatchObject({ ok: false });
    expect(await add({}, randomUUID())).toMatchObject({ ok: false });
    const syncs = await listProjectContentSyncs({
      organizationId: organization.id,
      projectId: project.id,
    });
    expect(syncs.map(({ syncConfig }) => syncConfig.projectFolder)).toEqual([
      "github/acme/web",
      "ios",
      "ios-watch",
      "copy",
    ]);
  });

  it("lets one sync of a Contentful space bring in a content type", async () => {
    const { organization, project, user } = await createSync();
    const connectionId = randomUUID();
    const add = (projectFolder: string, contentTypeIds: string[], connection = connectionId) =>
      saveProjectContentSync({
        organizationId: organization.id,
        projectId: project.id,
        syncConfig: {
          provider: "contentful",
          connectionId: connection,
          resourceKey: "Marketing site",
          providerFolder: "",
          projectFolder,
          contentTypeIds,
        },
        schedule: "manual",
        userId: user.id,
      });
    expect(await add("articles", ["article", "page"])).toMatchObject({ ok: true });
    expect(await add("banners", ["banner"])).toMatchObject({ ok: true });
    expect(await add("pages", ["banner-large", "page"])).toMatchObject({
      ok: false,
      error: { code: "content_sync_content_types_taken" },
    });
    expect(await add("other", ["page"], randomUUID())).toMatchObject({ ok: true });
  });

  it("lets only one of two people take a folder", async () => {
    const { organization, project, user, sync } = await createSync();
    const saved = await Promise.all(
      [randomUUID(), randomUUID()].map((connectionId) =>
        saveProjectContentSync({
          organizationId: organization.id,
          projectId: project.id,
          syncConfig: {
            ...(sync.syncConfig as ContentSyncConfig),
            connectionId,
            projectFolder: "ios",
          },
          schedule: "manual",
          userId: user.id,
        }),
      ),
    );
    expect(saved.filter(({ ok }) => ok)).toHaveLength(1);
  });
});

describe("startGithubPushContentSyncs", () => {
  it("starts the syncs that read the pushed branch", async () => {
    const { organization, project, user } = await createSync();
    const connectionId = randomUUID();
    const add = (config: Partial<ContentSyncConfig>) =>
      mustSave({
        organizationId: organization.id,
        projectId: project.id,
        syncConfig: {
          provider: "github",
          connectionId,
          resourceKey: "acme/mobile",
          providerFolder: "locales",
          projectFolder: "main",
          pathTemplate: "{{locale}}.json",
          syncOnPush: true,
          ...config,
        },
        schedule: "manual",
        userId: user.id,
      });
    const main = await add({});
    const release = await add({ projectFolder: "release", branch: "release" });
    await add({ projectFolder: "by-hand", providerFolder: "docs", syncOnPush: false });
    await add({ projectFolder: "other", connectionId: randomUUID() });

    const { queue, enqueue } = recordingQueue();
    const push = (branch: string) =>
      startGithubPushContentSyncs({
        organizationId: organization.id,
        githubInstallationRepositoryId: connectionId,
        branch,
        defaultBranch: "main",
        queue,
      });
    const startedSyncs = async () =>
      (
        await db
          .select()
          .from(schema.projectContentSyncRuns)
          .where(eq(schema.projectContentSyncRuns.projectId, project.id))
      ).map(({ syncId, trigger }) => [syncId, trigger]);

    expect(await push("feature")).toEqual({ started: 0 });
    expect(await push("main")).toEqual({ started: 1 });
    expect(await startedSyncs()).toEqual([[main.id, "push"]]);
    expect(await push("release")).toEqual({ started: 1 });
    expect(await startedSyncs()).toContainEqual([release.id, "push"]);
    expect(enqueue).toHaveBeenCalledTimes(2);
  });
});

describe("startContentfulPublishContentSyncs", () => {
  it("starts the syncs that bring in the published content type", async () => {
    const { organization, project, user } = await createSync();
    const connectionId = randomUUID();
    const add = (projectFolder: string, config: Partial<ContentSyncConfig>) =>
      mustSave({
        organizationId: organization.id,
        projectId: project.id,
        syncConfig: {
          provider: "contentful",
          connectionId,
          resourceKey: "Marketing site",
          providerFolder: "",
          projectFolder,
          syncOnPush: true,
          ...config,
        },
        schedule: "manual",
        userId: user.id,
      });
    const articles = await add("articles", { contentTypeIds: ["article", "page"] });
    await add("by-hand", { contentTypeIds: ["banner"], syncOnPush: false });
    await add("elsewhere", { contentTypeIds: ["article"], connectionId: randomUUID() });

    const { queue, enqueue } = recordingQueue();
    const publish = (contentTypeId: string | null) =>
      startContentfulPublishContentSyncs({
        organizationId: organization.id,
        connectionId,
        contentTypeId,
        queue,
      });

    expect(await publish("banner")).toEqual({ started: 0 });
    expect(await publish("article")).toEqual({ started: 1 });
    // The run is still going, so this publish waits for it to end.
    expect(await publish(null)).toEqual({ started: 0 });
    expect(enqueue).toHaveBeenCalledTimes(1);
    const [saved] = await db
      .select()
      .from(schema.projectContentSyncs)
      .where(eq(schema.projectContentSyncs.id, articles.id));
    expect(saved?.pushWaitingAt).not.toBeNull();
  });
});

describe("project content sync run lock", () => {
  it("lets only one of two simultaneous claims run", async () => {
    const { sync } = await createSync();

    const results = await Promise.all([
      claimProjectContentSyncRun({ sync, trigger: "manual", userId: null }),
      claimProjectContentSyncRun({ sync, trigger: "scheduled", userId: null }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, error: { code: "content_sync_in_progress" } },
    ]);
  });

  it("fails a run that outlived the timeout and lets a new one start", async () => {
    const { sync } = await createSync();
    const startedAt = new Date(Date.now() - STALE_CONTENT_SYNC_RUN_MS - 60_000);
    const stale = await claimProjectContentSyncRun({
      sync,
      trigger: "manual",
      userId: null,
      now: startedAt,
    });
    expect(stale.ok).toBe(true);

    const fresh = await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });

    expect(fresh.ok).toBe(true);
    const staleRun = await readRun(stale.ok ? stale.value.id : "");
    expect(staleRun).toMatchObject({ status: "failed", errorCode: "content_sync_stale" });
  });

  it("does not let one sync's run hold another sync", async () => {
    const first = await createSync();
    const second = await createSync();

    await claimProjectContentSyncRun({ sync: first.sync, trigger: "manual", userId: null });
    const other = await claimProjectContentSyncRun({
      sync: second.sync,
      trigger: "manual",
      userId: null,
    });

    expect(other.ok).toBe(true);
  });
});

describe("executeProjectContentSyncRun", () => {
  it("passes the saved settings to executeContentSyncConfig and records the summary", async () => {
    const { organization, project, sync } = await createSync();
    const summary = {
      pulled: { uploaded: 2, skipped: 1, failed: 0 },
      pushed: { written: 1, pullRequestUrl: "https://github.com/acme/web/pull/7" },
    };
    executeContentSyncConfigMock.mockResolvedValue(ok(summary));
    const { queue, enqueue } = recordingQueue();

    const started = await startProjectContentSyncRun({
      sync,
      trigger: "manual",
      userId: null,
      queue,
    });
    expect(started.ok).toBe(true);
    const runId = started.ok ? started.value.id : "";
    expect(enqueue).toHaveBeenCalledWith({ organizationId: organization.id, runId });

    await executeProjectContentSyncRun({ organizationId: organization.id, runId });

    expect(executeContentSyncConfigMock).toHaveBeenCalledWith({
      organizationId: organization.id,
      projectId: project.id,
      workflowId: sync.id,
      runId,
      syncConfig: expect.objectContaining({
        provider: "github",
        resourceKey: "acme/web",
        providerFolder: "locales",
        projectFolder: "github/acme/web",
        pathTemplate: "{{locale}}.json",
      }),
      pullRequestBranchKey: `sync-${sync.id}`,
    });
    expect(await readRun(runId)).toMatchObject({ status: "succeeded", summary });
  });

  it("records the provider's error and a generic one for a thrown error", async () => {
    const { organization, sync } = await createSync();
    executeContentSyncConfigMock.mockResolvedValueOnce(
      err({ code: "content_sync_connection_required", message: "Enable this repository." }),
    );
    const first = await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });
    const firstId = first.ok ? first.value.id : "";
    await executeProjectContentSyncRun({ organizationId: organization.id, runId: firstId });
    expect(await readRun(firstId)).toMatchObject({
      status: "failed",
      errorCode: "content_sync_connection_required",
      errorMessage: "Enable this repository.",
    });

    executeContentSyncConfigMock.mockRejectedValueOnce(new Error("git push failed: secret output"));
    const second = await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });
    const secondId = second.ok ? second.value.id : "";
    await executeProjectContentSyncRun({ organizationId: organization.id, runId: secondId });
    expect(await readRun(secondId)).toMatchObject({
      status: "failed",
      errorCode: "content_sync_failed",
      errorMessage: "The sync stopped unexpectedly.",
    });
  });

  it("does not run a run that already finished", async () => {
    const { organization, sync } = await createSync();
    const claimed = await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });
    const runId = claimed.ok ? claimed.value.id : "";
    await db
      .update(schema.projectContentSyncRuns)
      .set({ status: "failed" })
      .where(eq(schema.projectContentSyncRuns.id, runId));

    await executeProjectContentSyncRun({ organizationId: organization.id, runId });

    expect(executeContentSyncConfigMock).not.toHaveBeenCalled();
  });

  it("marks the run failed when the queue refuses it", async () => {
    const { sync } = await createSync();
    const queue: ProjectContentSyncQueue = {
      enqueue: vi.fn(async () => {
        throw new Error("queue down");
      }),
    };

    await expect(
      startProjectContentSyncRun({ sync, trigger: "manual", userId: null, queue }),
    ).rejects.toThrow("queue down");

    const [run] = await db
      .select()
      .from(schema.projectContentSyncRuns)
      .where(eq(schema.projectContentSyncRuns.syncId, sync.id));
    expect(run).toMatchObject({ status: "failed", errorCode: "content_sync_enqueue_failed" });
  });
});

describe("runDueProjectContentSyncs", () => {
  it("starts due syncs once, moves their next time and skips manual ones", async () => {
    const past = new Date(Date.now() - 2 * HOUR_MS);
    const due = await createSync({ schedule: "hourly", now: past });
    const manual = await createSync({ schedule: "manual", now: past });
    const { queue, enqueue } = recordingQueue();
    const now = new Date();

    const firstTick = await runDueProjectContentSyncs({ limit: 100, queue, now });
    const secondTick = await runDueProjectContentSyncs({ limit: 100, queue, now });

    const startedRunIds = enqueue.mock.calls.map(
      (call) => (call as unknown as [{ runId: string }])[0].runId,
    );
    const runs = await db
      .select()
      .from(schema.projectContentSyncRuns)
      .where(eq(schema.projectContentSyncRuns.syncId, due.sync.id));
    expect(runs.map((run) => run.id).filter((id) => startedRunIds.includes(id))).toHaveLength(1);
    expect(runs[0]).toMatchObject({ trigger: "scheduled", status: "running" });
    expect(firstTick.started).toBeGreaterThanOrEqual(1);
    expect(secondTick.started).toBe(0);

    const [advanced] = await db
      .select({ nextRunAt: schema.projectContentSyncs.nextRunAt })
      .from(schema.projectContentSyncs)
      .where(eq(schema.projectContentSyncs.id, due.sync.id));
    expect(advanced?.nextRunAt?.getTime()).toBe(past.getTime() + 3 * HOUR_MS);

    const manualRuns = await db
      .select()
      .from(schema.projectContentSyncRuns)
      .where(eq(schema.projectContentSyncRuns.syncId, manual.sync.id));
    expect(manualRuns).toHaveLength(0);
  });

  it("starts no run for an archived project", async () => {
    const past = new Date(Date.now() - 2 * HOUR_MS);
    const { project, sync } = await createSync({ schedule: "hourly", now: past });
    await db
      .update(schema.projects)
      .set({ isActive: false })
      .where(eq(schema.projects.id, project.id));
    const { queue } = recordingQueue();

    await runDueProjectContentSyncs({ limit: 100, queue });
    expect(
      await startProjectContentSyncRun({ sync, trigger: "manual", userId: null, queue }),
    ).toEqual(err({ code: "project_archived" }));

    const runs = await db
      .select({ id: schema.projectContentSyncRuns.id })
      .from(schema.projectContentSyncRuns)
      .where(eq(schema.projectContentSyncRuns.syncId, sync.id));
    expect(runs).toHaveLength(0);
  });

  it("moves the next time of a due sync whose last run is still going", async () => {
    const past = new Date(Date.now() - 2 * HOUR_MS);
    const { sync } = await createSync({ schedule: "hourly", now: past });
    await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });
    const { queue } = recordingQueue();
    const now = new Date();

    await runDueProjectContentSyncs({ limit: 100, queue, now });

    const runs = await db
      .select()
      .from(schema.projectContentSyncRuns)
      .where(eq(schema.projectContentSyncRuns.syncId, sync.id));
    expect(runs).toHaveLength(1);
    const [advanced] = await db
      .select({ nextRunAt: schema.projectContentSyncs.nextRunAt })
      .from(schema.projectContentSyncs)
      .where(eq(schema.projectContentSyncs.id, sync.id));
    expect(advanced?.nextRunAt?.getTime()).toBe(past.getTime() + 3 * HOUR_MS);
  });
});

describe("a push that arrives while a run is going", () => {
  /** A Bitbucket sync with Sync on push, whose first run is going when a push arrives. */
  async function pushDuringRun(input: { trigger?: "manual" | "scheduled" | "push" } = {}) {
    const world = await createSync();
    await saveBitbucketSync(world, { syncOnPush: true });
    const going = await claimProjectContentSyncRun({
      sync: world.sync,
      trigger: input.trigger ?? "manual",
      userId: null,
    });
    if (!going.ok) {
      throw new Error("expected a claim");
    }
    const { queue, enqueue } = recordingQueue();
    const push = () =>
      startProjectContentSyncRun({ sync: world.sync, trigger: "push", userId: null, queue });
    expect(await push()).toMatchObject({ ok: false, error: { code: "content_sync_in_progress" } });
    const ended = { organizationId: world.organization.id, runId: going.value.id };
    return { ...world, queue, enqueue, push, ended };
  }

  function saveBitbucketSync(
    world: Awaited<ReturnType<typeof createSync>>,
    options: { syncOnPush: boolean },
  ) {
    return mustSave({
      organizationId: world.organization.id,
      projectId: world.project.id,
      syncId: world.sync.id,
      syncConfig: {
        provider: "bitbucket",
        connectionId: `{${randomUUID()}}`,
        resourceKey: "acme/site",
        providerFolder: "locales",
        projectFolder: "bitbucket/acme/site",
        pathTemplate: "{{locale}}.json",
        syncOnPush: options.syncOnPush,
      },
      schedule: "manual",
      userId: world.user.id,
    });
  }

  function readRuns(world: Awaited<ReturnType<typeof createSync>>) {
    return listProjectContentSyncRuns({
      organizationId: world.organization.id,
      syncId: world.sync.id,
      limit: 10,
    });
  }

  it("starts one more run when that run ends, however many pushes arrived", async () => {
    const world = await pushDuringRun();
    await world.push();

    // Nothing starts while the run is still going, and the push keeps waiting.
    await startWaitingProjectContentSyncRun({ ...world.ended, queue: world.queue });
    expect(world.enqueue).not.toHaveBeenCalled();

    await failProjectContentSyncRun({ runId: world.ended.runId });
    await startWaitingProjectContentSyncRun({ ...world.ended, queue: world.queue });
    expect(world.enqueue).toHaveBeenCalledTimes(1);
    const [next] = await readRuns(world);
    expect(next).toMatchObject({ trigger: "push", status: "running" });

    // The second run has covered the pushes, so it is the last.
    await failProjectContentSyncRun({ runId: next!.id });
    await startWaitingProjectContentSyncRun({
      organizationId: world.organization.id,
      runId: next!.id,
      queue: world.queue,
    });
    expect(world.enqueue).toHaveBeenCalledTimes(1);
  });

  it("starts nothing more when another run started after the push", async () => {
    const world = await pushDuringRun();
    await failProjectContentSyncRun({ runId: world.ended.runId });
    const manual = await claimProjectContentSyncRun({
      sync: world.sync,
      trigger: "manual",
      userId: world.user.id,
    });
    expect(manual.ok).toBe(true);
    if (manual.ok) {
      await failProjectContentSyncRun({ runId: manual.value.id });
    }

    await startWaitingProjectContentSyncRun({ ...world.ended, queue: world.queue });

    expect(world.enqueue).not.toHaveBeenCalled();
  });

  it("starts nothing for Sync now or a due time that found a run going", async () => {
    const world = await createSync();
    await saveBitbucketSync(world, { syncOnPush: true });
    const { queue, enqueue } = recordingQueue();
    const going = await claimProjectContentSyncRun({
      sync: world.sync,
      trigger: "push",
      userId: null,
    });
    if (!going.ok) {
      throw new Error("expected a claim");
    }
    for (const trigger of ["manual", "scheduled"] as const) {
      await startProjectContentSyncRun({ sync: world.sync, trigger, userId: null, queue });
    }
    await failProjectContentSyncRun({ runId: going.value.id });

    await startWaitingProjectContentSyncRun({
      organizationId: world.organization.id,
      runId: going.value.id,
      queue,
    });

    expect(enqueue).not.toHaveBeenCalled();
  });

  it("forgets the push when Sync on push was turned off or the project archived", async () => {
    const off = await pushDuringRun();
    await failProjectContentSyncRun({ runId: off.ended.runId });
    await saveBitbucketSync(off, { syncOnPush: false });
    await startWaitingProjectContentSyncRun({ ...off.ended, queue: off.queue });
    await saveBitbucketSync(off, { syncOnPush: true });
    await startWaitingProjectContentSyncRun({ ...off.ended, queue: off.queue });
    expect(off.enqueue).not.toHaveBeenCalled();

    const archived = await pushDuringRun();
    await failProjectContentSyncRun({ runId: archived.ended.runId });
    const setActive = (isActive: boolean) =>
      db
        .update(schema.projects)
        .set({ isActive })
        .where(eq(schema.projects.id, archived.project.id));
    await setActive(false);
    await startWaitingProjectContentSyncRun({ ...archived.ended, queue: archived.queue });
    await setActive(true);
    await startWaitingProjectContentSyncRun({ ...archived.ended, queue: archived.queue });
    expect(archived.enqueue).not.toHaveBeenCalled();
  });

  it("is picked up by the timed job when the run died or the queue refused", async () => {
    const world = await pushDuringRun();
    const startedBy = async (now: Date, queue: ProjectContentSyncQueue) => {
      await runDueProjectContentSyncs({ limit: 100, queue, now });
      return (await readRuns(world)).filter((run) => run.trigger === "push");
    };

    // The first run still holds the sync.
    expect(await startedBy(new Date(), world.queue)).toHaveLength(0);

    const later = new Date(Date.now() + STALE_CONTENT_SYNC_RUN_MS + 60_000);
    const refusing = {
      enqueue: vi.fn(async () => {
        throw new Error("queue is down");
      }),
    };
    expect(await startedBy(later, refusing)).toMatchObject([
      { status: "failed", errorCode: "content_sync_enqueue_failed" },
    ]);
    expect(await startedBy(later, world.queue)).toHaveLength(2);
    expect(world.enqueue).toHaveBeenCalledTimes(1);
  });
});

describe("followingScheduledContentSyncRunAt", () => {
  it("keeps the schedule on its slots when the cron tick is late or several slots were missed", () => {
    const dueAt = new Date("2026-11-04T13:00:00.000Z");

    expect(
      followingScheduledContentSyncRunAt("hourly", dueAt, new Date("2026-11-04T13:14:59.000Z")),
    ).toEqual(new Date("2026-11-04T14:00:00.000Z"));
    expect(
      followingScheduledContentSyncRunAt("hourly", dueAt, new Date("2026-11-04T16:30:00.000Z")),
    ).toEqual(new Date("2026-11-04T17:00:00.000Z"));
    expect(
      followingScheduledContentSyncRunAt("daily", dueAt, new Date("2026-11-04T13:15:00.000Z")),
    ).toEqual(new Date("2026-11-05T13:00:00.000Z"));
  });
});

describe("closing runs", () => {
  it("does not reopen or rerun a run that was already failed as stale", async () => {
    const { organization, sync } = await createSync();
    const startedAt = new Date(Date.now() - STALE_CONTENT_SYNC_RUN_MS - 60_000);
    const stale = await claimProjectContentSyncRun({
      sync,
      trigger: "manual",
      userId: null,
      now: startedAt,
    });
    const staleId = stale.ok ? stale.value.id : "";
    const fresh = await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });
    expect(fresh.ok).toBe(true);

    await failProjectContentSyncRun({ runId: staleId });
    await executeProjectContentSyncRun({ organizationId: organization.id, runId: staleId });

    expect(executeContentSyncConfigMock).not.toHaveBeenCalled();
    expect(await readRun(staleId)).toMatchObject({
      status: "failed",
      errorCode: "content_sync_stale",
    });
  });

  it("closes a run whose workflow step died", async () => {
    const { sync } = await createSync();
    const claimed = await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });
    const runId = claimed.ok ? claimed.value.id : "";

    await failProjectContentSyncRun({ runId });

    expect(await readRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "content_sync_failed",
    });
  });

  it("reads the last run of each sync, and closes the ones that died", async () => {
    const first = await createSync();
    const { organization, project } = first;
    const others = await db
      .insert(schema.projectContentSyncs)
      .values(
        ["b", "c"].map((name) => ({
          organizationId: organization.id,
          projectId: project.id,
          syncConfig: { ...(first.sync.syncConfig as object), projectFolder: name } as never,
        })),
      )
      .returning();
    const [second, neverRan] = others;
    const now = new Date();
    const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
    const run = (syncId: string, status: "succeeded" | "failed" | "running", minutes: number) => ({
      organizationId: organization.id,
      projectId: project.id,
      syncId,
      status,
      trigger: "manual" as const,
      startedAt: minutesAgo(minutes),
      createdAt: minutesAgo(minutes),
    });
    await db
      .insert(schema.projectContentSyncRuns)
      .values([
        run(first.sync.id, "succeeded", 120),
        run(first.sync.id, "running", 60),
        run(second!.id, "failed", 90),
        run(second!.id, "running", 1),
      ]);

    const latest = await latestContentSyncRuns({
      organizationId: organization.id,
      syncIds: [first.sync.id, second!.id, neverRan!.id],
      now,
    });
    expect(latest.size).toBe(2);
    expect(latest.get(first.sync.id)).toMatchObject({
      status: "failed",
      errorCode: "content_sync_stale",
    });
    expect(latest.get(second!.id)).toMatchObject({ status: "running" });
  });

  it("shows a stale run as failed when the runs are listed", async () => {
    const { organization, sync } = await createSync();
    const startedAt = new Date(Date.now() - STALE_CONTENT_SYNC_RUN_MS - 60_000);
    await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null, now: startedAt });

    const runs = await listProjectContentSyncRuns({
      organizationId: organization.id,
      syncId: sync.id,
      limit: 10,
    });

    expect(runs[0]).toMatchObject({ status: "failed", errorCode: "content_sync_stale" });
  });
});

describe("deleteProjectContentSync", () => {
  it("refuses while a run is going and deletes once it has finished", async () => {
    const { organization, project, sync } = await createSync();
    const claimed = await claimProjectContentSyncRun({ sync, trigger: "manual", userId: null });

    expect(
      await deleteProjectContentSync({ organizationId: organization.id, projectId: project.id }),
    ).toEqual({ ok: false, error: { code: "content_sync_in_progress" } });

    await failProjectContentSyncRun({ runId: claimed.ok ? claimed.value.id : "" });
    expect(
      await deleteProjectContentSync({ organizationId: organization.id, projectId: project.id }),
    ).toMatchObject({ ok: true });
  });
});
