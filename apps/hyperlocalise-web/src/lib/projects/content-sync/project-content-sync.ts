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
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  lt,
  lte,
  max,
  ne,
  notExists,
  sql,
} from "drizzle-orm";

import {
  contentSyncFingerprintFromConfig,
  normalizeStoredContentSyncConfig,
  validateContentSyncConfig,
} from "@/lib/agents/content-sync/content-sync-config";
import {
  isSameSyncItem,
  isServiceSyncProvider,
  normalizeContentSyncConfig,
  PROJECT_CONTENT_SYNC_PROVIDERS,
  type ContentSyncConfig,
} from "@/lib/agents/content-sync/content-sync-types";
import {
  DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
  mergeGithubRepositoryAutomationSettings,
  normalizeStoredGithubRepositoryAutomationSettings,
} from "@/lib/agents/github/github-repository-automation-settings";
import { executeContentfulContentSync } from "@/lib/agents/content-sync/execute-contentful-content-sync";
import { executeContentSyncConfig } from "@/lib/agents/content-sync/execute-content-sync";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import type {
  ProjectContentSyncRunTrigger,
  ProjectContentSyncSchedule,
} from "@/lib/database/schema/project-content-sync";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";

import { executeServiceContentSync, saveServiceSyncAutomation } from "./service-sync";

const logger = createLogger("project-content-sync");

/**
 * A `running` run older than this is treated as dead and no longer holds the sync. It sits above
 * the longest a workflow step may run, so a live run is never taken over.
 */
export const STALE_CONTENT_SYNC_RUN_MS = 15 * 60 * 1000;

const SCHEDULE_INTERVAL_MS = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
} as const satisfies Record<Exclude<ProjectContentSyncSchedule, "manual">, number>;

const STALE_RUN_ERROR = {
  code: "content_sync_stale",
  message: "The sync did not finish in time.",
} as const;

const UNEXPECTED_RUN_ERROR = {
  code: "content_sync_failed",
  message: "The sync stopped unexpectedly.",
} as const;

export type ProjectContentSyncRow = typeof schema.projectContentSyncs.$inferSelect;
export type ProjectContentSyncRunRow = typeof schema.projectContentSyncRuns.$inferSelect;

function nextScheduledContentSyncRunAt(
  schedule: ProjectContentSyncSchedule,
  from: Date,
): Date | null {
  if (schedule === "manual") {
    return null;
  }
  return new Date(from.getTime() + SCHEDULE_INTERVAL_MS[schedule]);
}

/** Steps a due time forward by whole intervals, so late cron ticks do not push the schedule back. */
export function followingScheduledContentSyncRunAt(
  schedule: ProjectContentSyncSchedule,
  dueAt: Date,
  now: Date,
): Date | null {
  if (schedule === "manual") {
    return null;
  }
  const interval = SCHEDULE_INTERVAL_MS[schedule];
  const missed = Math.floor((now.getTime() - dueAt.getTime()) / interval);
  return new Date(dueAt.getTime() + (Math.max(missed, 0) + 1) * interval);
}

function contentSyncRunLockKey(syncId: string): string {
  return `project_content_sync:${syncId}`;
}

/** A project's syncs, oldest first. */
export async function listProjectContentSyncs(input: {
  organizationId: string;
  projectId: string;
}): Promise<ProjectContentSyncRow[]> {
  return db
    .select()
    .from(schema.projectContentSyncs)
    .where(
      and(
        eq(schema.projectContentSyncs.organizationId, input.organizationId),
        eq(schema.projectContentSyncs.projectId, input.projectId),
      ),
    )
    .orderBy(asc(schema.projectContentSyncs.createdAt), asc(schema.projectContentSyncs.id));
}

/** One of a project's syncs: the one named, else the project's first. */
export async function getProjectContentSync(input: {
  organizationId: string;
  projectId: string;
  syncId?: string;
}): Promise<ProjectContentSyncRow | null> {
  const syncs = await listProjectContentSyncs(input);
  return (input.syncId ? syncs.find((sync) => sync.id === input.syncId) : syncs[0]) ?? null;
}

export type ContentSyncClash = {
  code:
    | "content_sync_folder_taken"
    | "content_sync_repository_taken"
    | "content_sync_content_types_taken"
    | "content_sync_items_taken";
  /** The sync that is in the way. */
  resourceKey: string;
};

function foldersOverlap(left: string, right: string) {
  return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
}

/**
 * Whether two syncs of one service bring in the same content. No items means everything in the
 * workspace, site or space that the project folder is named after.
 */
function itemsOverlap(left: ContentSyncConfig, right: ContentSyncConfig) {
  const isSamePlace =
    left.projectFolder === right.projectFolder ||
    (left.container !== undefined && left.container.id === right.container?.id);
  return (
    isSamePlace &&
    (!left.items?.length ||
      !right.items?.length ||
      left.items.some((item) =>
        right.items!.some(
          (other) =>
            isSameSyncItem(item, other) ||
            // A folder of Storyblok has its path as an id, and brings in the folders inside it.
            (item.kind === "folder" &&
              other.kind === "folder" &&
              foldersOverlap(item.id, other.id)),
        ),
      ))
  );
}

/**
 * What keeps a sync from being saved next to the project's other ones. Two syncs can't share a
 * project folder, because each hides the files there that its own repository doesn't have. Nor can
 * they move the same files of one branch, because both would open a pull request for them, or the
 * same entries of one Contentful space, because each would take the other's translations for edits.
 * The syncs of one connected service share its folder, and can't bring in the same content.
 */
export function findContentSyncClash(
  config: ContentSyncConfig,
  others: ContentSyncConfig[],
): ContentSyncClash | null {
  const next = normalizeStoredContentSyncConfig(config);
  for (const other of others.map(normalizeStoredContentSyncConfig)) {
    if (isServiceSyncProvider(next.provider) && next.provider === other.provider) {
      if (itemsOverlap(next, other)) {
        return { code: "content_sync_items_taken", resourceKey: other.resourceKey };
      }
      continue;
    }
    if (foldersOverlap(next.projectFolder, other.projectFolder)) {
      return { code: "content_sync_folder_taken", resourceKey: other.resourceKey };
    }
    if (next.provider === "contentful") {
      const taken = other.provider === "contentful" ? (other.contentTypeIds ?? []) : [];
      if (
        next.connectionId === other.connectionId &&
        next.contentTypeIds?.some((id) => taken.includes(id))
      ) {
        return { code: "content_sync_content_types_taken", resourceKey: other.resourceKey };
      }
      continue;
    }
    if (
      next.provider === other.provider &&
      next.connectionId === other.connectionId &&
      next.gitlabConnectionId === other.gitlabConnectionId &&
      next.providerFolder === other.providerFolder &&
      next.pathTemplate === other.pathTemplate &&
      next.branch === other.branch
    ) {
      return { code: "content_sync_repository_taken", resourceKey: other.resourceKey };
    }
  }
  return null;
}

export function otherContentSyncConfigs(
  syncs: ProjectContentSyncRow[],
  syncId: string | undefined,
): ContentSyncConfig[] {
  return syncs
    .filter((sync) => sync.id !== syncId)
    .flatMap((sync) => normalizeContentSyncConfig(sync.syncConfig) ?? []);
}

/** Adds a sync to a project, or changes the one `syncId` names. */
export async function saveProjectContentSync(input: {
  organizationId: string;
  projectId: string;
  syncId?: string;
  syncConfig: ContentSyncConfig;
  schedule: ProjectContentSyncSchedule;
  userId: string | null;
  now?: Date;
}): Promise<Result<ProjectContentSyncRow, ContentSyncClash | { code: "content_sync_not_found" }>> {
  const now = input.now ?? new Date();
  const nextRunAt = nextScheduledContentSyncRunAt(input.schedule, now);
  const syncs = schema.projectContentSyncs;

  return db.transaction(async (tx) => {
    // Two people saving at once must each see the other's folder.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`project_content_syncs:${input.projectId}`}, 0))`,
    );
    const existing = await tx
      .select()
      .from(syncs)
      .where(
        and(eq(syncs.organizationId, input.organizationId), eq(syncs.projectId, input.projectId)),
      );
    const clash = findContentSyncClash(
      input.syncConfig,
      otherContentSyncConfigs(existing, input.syncId),
    );
    if (clash) {
      return err(clash);
    }

    if (!input.syncId) {
      const [created] = await tx
        .insert(syncs)
        .values({
          organizationId: input.organizationId,
          projectId: input.projectId,
          syncConfig: input.syncConfig,
          schedule: input.schedule,
          nextRunAt,
          updatedByUserId: input.userId,
        })
        .returning();
      if (!created) {
        throw new Error("project content sync insert returned no row");
      }
      await saveServiceSyncAutomation(tx, created, input.syncConfig);
      return ok(created);
    }

    const [updated] = await tx
      .update(syncs)
      .set({
        syncConfig: input.syncConfig,
        schedule: input.schedule,
        // Keep the next scheduled time when only the settings change, so saving does not delay a run.
        nextRunAt: sql`case when ${syncs.schedule} = ${input.schedule} then coalesce(${syncs.nextRunAt}, ${nextRunAt?.toISOString() ?? null}::timestamptz) else ${nextRunAt?.toISOString() ?? null}::timestamptz end`,
        updatedByUserId: input.userId,
        updatedAt: now,
      })
      .where(
        and(
          eq(syncs.id, input.syncId),
          eq(syncs.organizationId, input.organizationId),
          eq(syncs.projectId, input.projectId),
        ),
      )
      .returning();
    if (!updated) {
      return err({ code: "content_sync_not_found" as const });
    }
    await saveServiceSyncAutomation(tx, updated, input.syncConfig);
    return ok(updated);
  });
}

/** An active content-sync automation already moving the same repository folder into this project. */
export async function findOverlappingContentSyncAutomation(input: {
  organizationId: string;
  projectId: string;
  syncConfig: ContentSyncConfig;
}): Promise<{ id: string } | null> {
  const [automation] = await db
    .select({ id: schema.workspaceAutomations.id })
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.organizationId, input.organizationId),
        eq(schema.workspaceAutomations.projectId, input.projectId),
        eq(schema.workspaceAutomations.kind, "content_sync"),
        eq(schema.workspaceAutomations.status, "active"),
        eq(
          schema.workspaceAutomations.syncFingerprint,
          contentSyncFingerprintFromConfig(input.syncConfig),
        ),
      ),
    )
    .limit(1);
  return automation ?? null;
}

/**
 * Whether the repository's own Automation settings in Integrations already move its files to or
 * from this project. A GitHub sync next to them would do the same work twice.
 */
export async function githubAutomationCoversProject(input: {
  organizationId: string;
  projectId: string;
  githubInstallationRepositoryId: string;
}): Promise<boolean> {
  const table = schema.githubRepositoryAutomationSettings;
  const [row] = await db
    .select({ settings: table.settings })
    .from(table)
    .where(
      and(
        eq(table.organizationId, input.organizationId),
        eq(table.githubInstallationRepositoryId, input.githubInstallationRepositoryId),
      ),
    )
    .limit(1);
  if (!row) {
    return false;
  }
  const { trigger, workflows } = mergeGithubRepositoryAutomationSettings(
    DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
    normalizeStoredGithubRepositoryAutomationSettings(row.settings),
  );
  return (
    Boolean(trigger) &&
    [workflows.pushSource, workflows.pullTranslations].some(
      (workflow) => workflow.enabled && workflow.projectId === input.projectId,
    )
  );
}

/** Starts the GitHub syncs that run on push and read the pushed branch. */
export async function startGithubPushContentSyncs(input: {
  organizationId: string;
  githubInstallationRepositoryId: string;
  branch: string;
  /** What a sync without a branch of its own reads. */
  defaultBranch: string | undefined;
  queue: ProjectContentSyncQueue;
}): Promise<{ started: number }> {
  const syncs = await db
    .select()
    .from(schema.projectContentSyncs)
    .where(
      and(
        eq(schema.projectContentSyncs.organizationId, input.organizationId),
        sql`${schema.projectContentSyncs.syncConfig}->>'provider' = 'github'`,
        sql`${schema.projectContentSyncs.syncConfig}->>'connectionId' = ${input.githubInstallationRepositoryId}`,
      ),
    );
  return startPushRuns({
    syncs: syncs.filter(({ syncConfig }) => {
      const config = normalizeContentSyncConfig(syncConfig);
      const branch = config?.branch?.trim() || input.defaultBranch;
      return contentSyncRunsOnPush(config) && branch === input.branch;
    }),
    queue: input.queue,
  });
}

/** Starts the Contentful syncs that run on publish and bring in the published entry's type. */
export async function startContentfulPublishContentSyncs(input: {
  organizationId: string;
  connectionId: string;
  /** Null when Contentful didn't name it: then every sync of the connection looks. */
  contentTypeId: string | null;
  queue: ProjectContentSyncQueue;
}): Promise<{ started: number }> {
  const syncs = await db
    .select()
    .from(schema.projectContentSyncs)
    .where(
      and(
        eq(schema.projectContentSyncs.organizationId, input.organizationId),
        sql`${schema.projectContentSyncs.syncConfig}->>'provider' = 'contentful'`,
        sql`${schema.projectContentSyncs.syncConfig}->>'connectionId' = ${input.connectionId}`,
      ),
    );
  return startPushRuns({
    syncs: syncs.filter(({ syncConfig }) => {
      const config = normalizeContentSyncConfig(syncConfig);
      return (
        contentSyncRunsOnPush(config) &&
        (input.contentTypeId === null || config?.contentTypeIds?.includes(input.contentTypeId))
      );
    }),
    queue: input.queue,
  });
}

async function startPushRuns(input: {
  syncs: ProjectContentSyncRow[];
  queue: ProjectContentSyncQueue;
}): Promise<{ started: number }> {
  let started = 0;
  for (const sync of input.syncs) {
    try {
      const run = await startProjectContentSyncRun({
        sync,
        trigger: "push",
        userId: null,
        queue: input.queue,
      });
      started += isErr(run) ? 0 : 1;
    } catch (error) {
      // One sync that can't start doesn't keep the push from the others.
      logger.error(
        { syncId: sync.id, err: serializeErrorForLog(error) },
        "project content sync for a push could not start",
      );
    }
  }
  return { started };
}

/** Deletes a sync and its run history, unless a run is going: that run still holds the repository. */
export async function deleteProjectContentSync(input: {
  organizationId: string;
  projectId: string;
  syncId?: string;
  now?: Date;
}): Promise<Result<void, { code: "content_sync_not_found" | "content_sync_in_progress" }>> {
  const sync = await getProjectContentSync(input);
  if (!sync) {
    return err({ code: "content_sync_not_found" as const });
  }
  return db.transaction(async (tx) => {
    await lockContentSyncRuns(tx, sync.id);
    await failStaleContentSyncRuns({
      executor: tx,
      syncIds: [sync.id],
      now: input.now ?? new Date(),
    });
    if (await hasRunningContentSyncRun(tx, sync.id)) {
      return err({ code: "content_sync_in_progress" as const });
    }
    await tx.delete(schema.projectContentSyncs).where(eq(schema.projectContentSyncs.id, sync.id));
    return ok(undefined);
  });
}

export async function listProjectContentSyncRuns(input: {
  organizationId: string;
  syncId: string;
  limit: number;
  now?: Date;
}): Promise<ProjectContentSyncRunRow[]> {
  // A run whose workflow died shows as failed at once instead of holding Sync now until the cron runs.
  await failStaleContentSyncRuns({
    executor: db,
    syncIds: [input.syncId],
    now: input.now ?? new Date(),
  });
  return db
    .select()
    .from(schema.projectContentSyncRuns)
    .where(
      and(
        eq(schema.projectContentSyncRuns.organizationId, input.organizationId),
        eq(schema.projectContentSyncRuns.syncId, input.syncId),
      ),
    )
    .orderBy(desc(schema.projectContentSyncRuns.createdAt))
    .limit(input.limit);
}

/** The last run of each sync. A sync that never ran is left out. */
export async function latestContentSyncRuns(input: {
  organizationId: string;
  syncIds: string[];
  now?: Date;
}): Promise<Map<string, ProjectContentSyncRunRow>> {
  if (input.syncIds.length === 0) {
    return new Map();
  }
  await failStaleContentSyncRuns({
    executor: db,
    syncIds: input.syncIds,
    now: input.now ?? new Date(),
  });
  const runs = schema.projectContentSyncRuns;
  const rows = await db
    .selectDistinctOn([runs.syncId])
    .from(runs)
    .where(and(eq(runs.organizationId, input.organizationId), inArray(runs.syncId, input.syncIds)))
    .orderBy(runs.syncId, desc(runs.createdAt));
  return new Map(rows.map((run) => [run.syncId, run]));
}

/** When each sync last brought content in. A sync that never did is left out. */
export async function lastSyncedTimes(input: {
  organizationId: string;
  syncIds: string[];
}): Promise<Map<string, Date>> {
  if (input.syncIds.length === 0) {
    return new Map();
  }
  const runs = schema.projectContentSyncRuns;
  const rows = await db
    .select({ syncId: runs.syncId, lastSyncedAt: max(runs.completedAt) })
    .from(runs)
    .where(
      and(
        eq(runs.organizationId, input.organizationId),
        inArray(runs.syncId, input.syncIds),
        eq(runs.status, "succeeded"),
      ),
    )
    .groupBy(runs.syncId);
  return new Map(
    rows.flatMap(({ syncId, lastSyncedAt }) =>
      lastSyncedAt ? [[syncId, lastSyncedAt] as const] : [],
    ),
  );
}

async function failStaleContentSyncRuns(input: {
  executor: DatabaseTransaction | typeof db;
  syncIds?: string[];
  now: Date;
}) {
  const cutoff = new Date(input.now.getTime() - STALE_CONTENT_SYNC_RUN_MS);
  const filters = [
    eq(schema.projectContentSyncRuns.status, "running"),
    lt(schema.projectContentSyncRuns.startedAt, cutoff),
  ];
  if (input.syncIds) {
    filters.push(inArray(schema.projectContentSyncRuns.syncId, input.syncIds));
  }
  const failed = await input.executor
    .update(schema.projectContentSyncRuns)
    .set({
      status: "failed",
      errorCode: STALE_RUN_ERROR.code,
      errorMessage: STALE_RUN_ERROR.message,
      completedAt: input.now,
    })
    .where(and(...filters))
    .returning({ id: schema.projectContentSyncRuns.id });
  for (const run of failed) {
    logger.error({ runId: run.id }, "project content sync run timed out");
  }
}

async function lockContentSyncRuns(tx: DatabaseTransaction, syncId: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${contentSyncRunLockKey(syncId)}, 0))`,
  );
}

async function hasRunningContentSyncRun(tx: DatabaseTransaction, syncId: string) {
  const [active] = await tx
    .select({ id: schema.projectContentSyncRuns.id })
    .from(schema.projectContentSyncRuns)
    .where(
      and(
        eq(schema.projectContentSyncRuns.syncId, syncId),
        eq(schema.projectContentSyncRuns.status, "running"),
      ),
    )
    .limit(1);
  return Boolean(active);
}

async function setPushWaiting(
  executor: DatabaseTransaction | typeof db,
  syncId: string,
  pushWaitingAt: Date | null,
) {
  await executor
    .update(schema.projectContentSyncs)
    // Not a change of the settings, so updatedAt stays as it is.
    .set({ pushWaitingAt, updatedAt: sql`${schema.projectContentSyncs.updatedAt}` })
    .where(eq(schema.projectContentSyncs.id, syncId));
}

/** Whether a push to its repository, or an entry published in Contentful, starts this sync. */
export function contentSyncRunsOnPush(config: ContentSyncConfig | null): boolean {
  return (
    config !== null &&
    PROJECT_CONTENT_SYNC_PROVIDERS.has(config.provider) &&
    config.syncOnPush === true
  );
}

/**
 * Claims the sync's one active run. The advisory lock lasts only for this transaction, so
 * two claims cannot both see no running row; the `running` row then holds the sync until it
 * finishes or goes stale.
 *
 * A push that finds a run going waits for it: that run may have read the branch before the push,
 * so `startWaitingProjectContentSyncRun` starts another once it ends. A run that starts now reads
 * everything pushed so far, so it leaves nothing waiting.
 */
export async function claimProjectContentSyncRun(input: {
  sync: Pick<ProjectContentSyncRow, "id" | "organizationId" | "projectId">;
  trigger: ProjectContentSyncRunTrigger;
  userId: string | null;
  now?: Date;
}): Promise<Result<ProjectContentSyncRunRow, { code: "content_sync_in_progress" }>> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockContentSyncRuns(tx, input.sync.id);
    await failStaleContentSyncRuns({ executor: tx, syncIds: [input.sync.id], now });
    if (await hasRunningContentSyncRun(tx, input.sync.id)) {
      if (input.trigger === "push") {
        await setPushWaiting(tx, input.sync.id, now);
      }
      return err({ code: "content_sync_in_progress" as const });
    }
    await setPushWaiting(tx, input.sync.id, null);

    const [run] = await tx
      .insert(schema.projectContentSyncRuns)
      .values({
        syncId: input.sync.id,
        organizationId: input.sync.organizationId,
        projectId: input.sync.projectId,
        trigger: input.trigger,
        status: "running",
        triggeredByUserId: input.userId,
        startedAt: now,
      })
      .returning();
    if (!run) {
      throw new Error("project content sync run insert returned no row");
    }
    return ok(run);
  });
}

async function finishProjectContentSyncRun(input: {
  runId: string;
  outcome:
    | { status: "succeeded"; summary: Record<string, unknown> }
    | {
        status: "failed";
        error: { code: string; message: string };
        /** What is known of the run, such as the service it ran with. */
        summary?: Record<string, unknown>;
      };
}) {
  // Only a running run is finished: once failed as stale, another run may already hold the sync.
  const finished = await db
    .update(schema.projectContentSyncRuns)
    .set(
      input.outcome.status === "succeeded"
        ? {
            status: "succeeded",
            summary: input.outcome.summary,
            errorCode: null,
            errorMessage: null,
            completedAt: new Date(),
          }
        : {
            status: "failed",
            summary: input.outcome.summary ?? null,
            errorCode: input.outcome.error.code,
            errorMessage: input.outcome.error.message,
            completedAt: new Date(),
          },
    )
    .where(
      and(
        eq(schema.projectContentSyncRuns.id, input.runId),
        eq(schema.projectContentSyncRuns.status, "running"),
      ),
    )
    .returning({ id: schema.projectContentSyncRuns.id });
  if (finished.length === 0) {
    logger.warn(
      { runId: input.runId, outcome: input.outcome.status },
      "project content sync run finished after it was closed",
    );
  }
}

/** Closes a run whose workflow failed outside the sync itself, such as a step that timed out. */
export async function failProjectContentSyncRun(input: { runId: string }) {
  await finishProjectContentSyncRun({
    runId: input.runId,
    outcome: { status: "failed", error: UNEXPECTED_RUN_ERROR },
  });
}

/** Runs a claimed sync to the end and records the outcome; never throws. */
export async function executeProjectContentSyncRun(input: {
  organizationId: string;
  runId: string;
}): Promise<void> {
  // Known once the settings are read, so a run that throws still records its service.
  let provider: ContentSyncConfig["provider"] | undefined;
  try {
    const [row] = await db
      .select({ run: schema.projectContentSyncRuns, sync: schema.projectContentSyncs })
      .from(schema.projectContentSyncRuns)
      .innerJoin(
        schema.projectContentSyncs,
        eq(schema.projectContentSyncs.id, schema.projectContentSyncRuns.syncId),
      )
      .where(
        and(
          eq(schema.projectContentSyncRuns.organizationId, input.organizationId),
          eq(schema.projectContentSyncRuns.id, input.runId),
        ),
      )
      .limit(1);
    if (!row) {
      logger.warn({ runId: input.runId }, "project content sync run not found");
      return;
    }
    if (row.run.status !== "running") {
      logger.warn(
        { runId: input.runId, status: row.run.status },
        "project content sync run already finished",
      );
      return;
    }
    // The lease counts from when the work starts, not from when the run was queued. A run failed
    // as stale since it was read no longer holds the sync, so it must not start.
    const started = await db
      .update(schema.projectContentSyncRuns)
      .set({ startedAt: new Date() })
      .where(
        and(
          eq(schema.projectContentSyncRuns.id, row.run.id),
          eq(schema.projectContentSyncRuns.status, "running"),
        ),
      )
      .returning({ id: schema.projectContentSyncRuns.id });
    if (started.length === 0) {
      logger.warn({ runId: input.runId }, "project content sync run closed before it started");
      return;
    }

    const config = validateContentSyncConfig(
      normalizeContentSyncConfig(row.sync.syncConfig),
      PROJECT_CONTENT_SYNC_PROVIDERS,
    );
    if (isErr(config)) {
      await finishProjectContentSyncRun({
        runId: input.runId,
        outcome: { status: "failed", error: config.error },
      });
      return;
    }

    provider = config.value.provider;
    const run = {
      organizationId: row.sync.organizationId,
      projectId: row.sync.projectId,
      runId: row.run.id,
      syncConfig: config.value,
    };
    const result = isServiceSyncProvider(provider)
      ? await executeServiceContentSync({ ...run, syncId: row.sync.id, provider })
      : provider === "contentful"
        ? await executeContentfulContentSync({ ...run, syncId: row.sync.id })
        : await executeContentSyncConfig({
            ...run,
            workflowId: row.sync.id,
            // One branch per sync, so a scheduled sync keeps updating its open pull request.
            pullRequestBranchKey: `sync-${row.sync.id}`,
          });
    await finishProjectContentSyncRun({
      runId: input.runId,
      outcome: isErr(result)
        ? {
            status: "failed",
            error: result.error,
            summary: { provider: config.value.provider },
          }
        : { status: "succeeded", summary: { ...result.value, provider: config.value.provider } },
    });
    logger.info(
      { runId: input.runId, syncId: row.sync.id, ok: !isErr(result) },
      "project content sync run finished",
    );
  } catch (error) {
    logger.error(
      { runId: input.runId, err: serializeErrorForLog(error) },
      "project content sync run threw",
    );
    await finishProjectContentSyncRun({
      runId: input.runId,
      outcome: {
        status: "failed",
        error: UNEXPECTED_RUN_ERROR,
        ...(provider ? { summary: { provider } } : {}),
      },
    }).catch((finishError: unknown) => {
      logger.error(
        { runId: input.runId, err: serializeErrorForLog(finishError) },
        "project content sync run could not be marked failed",
      );
    });
  }
}

/** Claims a run and hands it to the queue. Shared by Sync now, a push and the timed job. */
export async function startProjectContentSyncRun(input: {
  sync: Pick<ProjectContentSyncRow, "id" | "organizationId" | "projectId">;
  trigger: ProjectContentSyncRunTrigger;
  userId: string | null;
  queue: ProjectContentSyncQueue;
}): Promise<
  Result<
    ProjectContentSyncRunRow,
    { code: "content_sync_in_progress" | typeof PROJECT_ARCHIVED_ERROR.code }
  >
> {
  // A sync uploads source files, which an archived project refuses.
  if (await projectIsArchived(input.sync.projectId)) {
    return err({ code: PROJECT_ARCHIVED_ERROR.code });
  }
  const claimed = await claimProjectContentSyncRun(input);
  if (isErr(claimed)) {
    return claimed;
  }

  try {
    await input.queue.enqueue({
      organizationId: input.sync.organizationId,
      runId: claimed.value.id,
    });
  } catch (error) {
    await finishProjectContentSyncRun({
      runId: claimed.value.id,
      outcome: {
        status: "failed",
        error: { code: "content_sync_enqueue_failed", message: "The sync could not be started." },
      },
    });
    if (input.trigger === "push") {
      // Claiming the run cleared the push, so keep it for the timed job.
      await setPushWaiting(db, input.sync.id, new Date());
    }
    throw error;
  }

  logger.info(
    { runId: claimed.value.id, syncId: input.sync.id, trigger: input.trigger },
    "project content sync run queued",
  );
  return claimed;
}

/**
 * Starts the run that a push asked for while another run was going. Called when a run ends. It
 * reads under the lock that a push takes, so a push either is seen here or finds no run going and
 * starts its own.
 */
export async function startWaitingProjectContentSyncRun(input: {
  organizationId: string;
  runId: string;
  queue: ProjectContentSyncQueue;
}): Promise<void> {
  const [ended] = await db
    .select({ syncId: schema.projectContentSyncRuns.syncId })
    .from(schema.projectContentSyncRuns)
    .where(
      and(
        eq(schema.projectContentSyncRuns.organizationId, input.organizationId),
        eq(schema.projectContentSyncRuns.id, input.runId),
      ),
    )
    .limit(1);
  if (!ended) {
    return;
  }
  const sync = await db.transaction(async (tx) => {
    await lockContentSyncRuns(tx, ended.syncId);
    const [row] = await tx
      .select()
      .from(schema.projectContentSyncs)
      .where(eq(schema.projectContentSyncs.id, ended.syncId))
      .limit(1);
    return row ?? null;
  });
  if (sync?.pushWaitingAt) {
    await startRunForWaitingPush({ sync, queue: input.queue });
  }
}

async function startRunForWaitingPush(input: {
  sync: ProjectContentSyncRow;
  queue: ProjectContentSyncQueue;
}): Promise<boolean> {
  // Sync on push may have been turned off since the push.
  if (!contentSyncRunsOnPush(normalizeContentSyncConfig(input.sync.syncConfig))) {
    await setPushWaiting(db, input.sync.id, null);
    return false;
  }
  const started = await startProjectContentSyncRun({
    sync: input.sync,
    trigger: "push",
    userId: null,
    queue: input.queue,
  });
  if (isErr(started) && started.error.code === PROJECT_ARCHIVED_ERROR.code) {
    await setPushWaiting(db, input.sync.id, null);
  }
  return !isErr(started);
}

export async function runDueProjectContentSyncs(input: {
  limit: number;
  queue: ProjectContentSyncQueue;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  await failStaleContentSyncRuns({ executor: db, now });

  const due = await db
    .select()
    .from(schema.projectContentSyncs)
    .where(
      and(
        ne(schema.projectContentSyncs.schedule, "manual"),
        lte(schema.projectContentSyncs.nextRunAt, now),
      ),
    )
    .orderBy(asc(schema.projectContentSyncs.nextRunAt))
    .limit(input.limit);

  let started = 0;
  let skipped = 0;
  let failed = 0;
  for (const sync of due) {
    try {
      if (!sync.nextRunAt) {
        continue;
      }
      // Moving next_run_at first means an overlapping tick, or a run that fails, waits for the next slot.
      const advanced = await db
        .update(schema.projectContentSyncs)
        .set({
          nextRunAt: followingScheduledContentSyncRunAt(sync.schedule, sync.nextRunAt, now),
        })
        .where(
          and(
            eq(schema.projectContentSyncs.id, sync.id),
            lte(schema.projectContentSyncs.nextRunAt, now),
          ),
        )
        .returning({ id: schema.projectContentSyncs.id });
      if (advanced.length === 0) {
        skipped += 1;
        continue;
      }

      const result = await startProjectContentSyncRun({
        sync,
        trigger: "scheduled",
        userId: null,
        queue: input.queue,
      });
      if (isErr(result)) {
        skipped += 1;
        continue;
      }
      started += 1;
    } catch (error) {
      failed += 1;
      logger.error(
        { syncId: sync.id, err: serializeErrorForLog(error) },
        "scheduled project content sync could not start",
      );
    }
  }

  // Pushes whose run did not start when the one before it ended, such as after a run that died.
  // Read after the due syncs, because a run that started above has covered its push.
  const waiting = await db
    .select()
    .from(schema.projectContentSyncs)
    .where(
      and(
        isNotNull(schema.projectContentSyncs.pushWaitingAt),
        notExists(
          db
            .select({ id: schema.projectContentSyncRuns.id })
            .from(schema.projectContentSyncRuns)
            .where(
              and(
                eq(schema.projectContentSyncRuns.syncId, schema.projectContentSyncs.id),
                eq(schema.projectContentSyncRuns.status, "running"),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(schema.projectContentSyncs.pushWaitingAt))
    .limit(input.limit);
  for (const sync of waiting) {
    try {
      if (await startRunForWaitingPush({ sync, queue: input.queue })) {
        started += 1;
      } else {
        skipped += 1;
      }
    } catch (error) {
      failed += 1;
      logger.error(
        { syncId: sync.id, err: serializeErrorForLog(error) },
        "project content sync for a waiting push could not start",
      );
    }
  }

  return { due: due.length + waiting.length, started, skipped, failed };
}
