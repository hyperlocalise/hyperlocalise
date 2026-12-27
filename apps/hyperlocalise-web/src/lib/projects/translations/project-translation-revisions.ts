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
import { and, eq, inArray, sql } from "drizzle-orm";

import type { ActivityActorKind } from "@/lib/activity-log/activity-log-contract";
import { schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { isPluginDocumentSourcePath } from "@/lib/projects/files/plugin-document-source-path";
import type { TranslationRevisionQaCheck } from "@/lib/qa/revision-qa-check";
import { tagSyncChanges, type SyncChangeActor } from "@/lib/sync/sync-changes";

import { changedSinceJobStarted } from "./project-translation-job-guard";
import type { TranslationOrigin } from "./translation-origin-rule";

const logger = createLogger("project-translation-revisions");

type Provenance = (typeof schema.projectTranslations.$inferSelect)["provenance"];
type Status = (typeof schema.projectTranslations.$inferSelect)["status"];

export type TranslationRevisionActor = {
  actorKind: ActivityActorKind;
  actorUserId: string | null;
};

/** The `project_translations` columns a revision copies; pass to `.returning()` on every write. */
export const projectTranslationRevisionColumns = {
  id: schema.projectTranslations.id,
  organizationId: schema.projectTranslations.organizationId,
  projectId: schema.projectTranslations.projectId,
  translationKeyId: schema.projectTranslations.translationKeyId,
  targetLocale: schema.projectTranslations.targetLocale,
  text: schema.projectTranslations.text,
  status: schema.projectTranslations.status,
  provenance: schema.projectTranslations.provenance,
  origin: schema.projectTranslations.origin,
  sourceJobId: schema.projectTranslations.sourceJobId,
};

export type ProjectTranslationRevisionSource = {
  id: string;
  organizationId: string;
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
  text: string;
  status: Status;
  provenance: Provenance;
  origin: TranslationOrigin;
  sourceJobId: string | null;
};

type ProjectTranslationSnapshot = ProjectTranslationRevisionSource & { updatedAt: Date };

/** Translations as they were before a write, keyed by translation id. */
export type ProjectTranslationSnapshots = Map<string, ProjectTranslationSnapshot>;

export function revisionActorForProvenance(provenance: Provenance): TranslationRevisionActor {
  switch (provenance) {
    case "agent":
      return { actorKind: "agent", actorUserId: null };
    case "manual":
      return { actorKind: "user", actorUserId: null };
    case "translation_job":
    case "import":
      return { actorKind: "system", actorUserId: null };
  }
}

/**
 * The change-log actor for a revision actor. An API key acts for its person; a person or key
 * with no user id is logged as the system, since a user actor needs an id.
 */
export function syncActorForRevisionActor(actor: TranslationRevisionActor): SyncChangeActor {
  switch (actor.actorKind) {
    case "agent":
    case "system":
      return { actorKind: actor.actorKind, actorUserId: actor.actorUserId };
    case "user":
    case "api_key":
      return actor.actorUserId
        ? { actorKind: "user", actorUserId: actor.actorUserId }
        : { actorKind: "system" };
  }
}

function defaultOperationId(row: ProjectTranslationRevisionSource): string | null {
  return row.provenance === "translation_job" && row.sourceJobId ? `job:${row.sourceJobId}` : null;
}

type ProjectTranslationWriteScope = {
  organizationId: string;
  translationKeyIds: string[];
  targetLocales: string[];
};

/** A write scope plus the Harmonia change-log tags for the transaction (HL-1105). */
export type ProjectTranslationWriteInput = ProjectTranslationWriteScope & {
  /** Who makes the write; stored on its `sync_changes` rows. */
  actor: SyncChangeActor;
  operationId?: string;
  /** See `tagSyncChanges`. */
  bulk?: boolean;
};

/**
 * Runs a write to `project_translations` and its revisions in one transaction. `write` gets the
 * transaction and the translations as they were once the keys were locked; it must write through
 * that transaction and call `recordProjectTranslationRevisions` with it.
 *
 * The key rows are locked rather than the translations, because a translation that does not
 * exist yet has no row to lock. The editor in go-svc takes the same key locks, so concurrent
 * writes to a key run one at a time and each revision records the value its write left behind.
 *
 * The transaction is tagged with `scope.actor` (and `operationId`/`bulk`) for the Harmonia change
 * log before anything is written. When `database` is an outer transaction, the tags replace the
 * outer ones for the rest of that transaction.
 */
/**
 * True for a row of `project_translations` whose segment is not locked in its language. A lock
 * refuses every writer's change to the translation's text or status. Use it inside the
 * transaction of `writeProjectTranslations`, which has already locked the key rows, so a lock set
 * at the same time is either seen or waits for the write.
 */
export function translationSegmentNotLocked() {
  return sql`not exists (
    select 1 from ${schema.projectContentEditorSegmentLocks} locks
    where locks.organization_id = ${schema.projectTranslations.organizationId}
      and locks.project_id = ${schema.projectTranslations.projectId}::text
      and locks.target_locale = ${schema.projectTranslations.targetLocale}
      and locks.external_string_id = ${schema.projectTranslations.translationKeyId}::text
  )`;
}

/**
 * The segment locks on some keys in some languages, as `lockedSegmentId(keyId, locale)`. Pass the
 * transaction of `writeProjectTranslations`, after it locked the keys.
 */
export async function listLockedSegments(
  database: DatabaseClient,
  input: {
    organizationId: string;
    projectId: string;
    translationKeyIds: readonly string[];
    targetLocales: readonly string[];
  },
): Promise<Set<string>> {
  const locked = new Set<string>();
  const keyIds = [...new Set(input.translationKeyIds)];
  const locales = [...new Set(input.targetLocales)];
  if (keyIds.length === 0 || locales.length === 0) return locked;
  const locks = schema.projectContentEditorSegmentLocks;
  const rows = await database
    .select({ externalStringId: locks.externalStringId, targetLocale: locks.targetLocale })
    .from(locks)
    .where(
      and(
        eq(locks.organizationId, input.organizationId),
        eq(locks.projectId, input.projectId),
        inArray(locks.externalStringId, keyIds),
        inArray(locks.targetLocale, locales),
      ),
    );
  for (const row of rows) locked.add(lockedSegmentId(row.externalStringId, row.targetLocale));
  return locked;
}

export function lockedSegmentId(translationKeyId: string, targetLocale: string) {
  return `${translationKeyId.toLowerCase()}\u0000${targetLocale}`;
}

/**
 * When a translation job started, for {@link changedSinceJobStarted}: its row's `created_at`.
 * Null when the job row is gone. A plugin asks for a job before the document it sent is read, and
 * reading it flags outdated translations, so there the job counts from when the document was read.
 */
export async function loadJobStartedAt(
  database: DatabaseClient,
  input: { organizationId: string; jobId: string },
): Promise<Date | null> {
  const [job] = await database
    .select({
      createdAt: schema.jobs.createdAt,
      sourcePath: schema.repositorySourceFileVersions.sourcePath,
      sourceReadAt: schema.repositorySourceFileVersions.ingestedAt,
    })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .leftJoin(
      schema.repositorySourceFileVersions,
      eq(schema.repositorySourceFileVersions.id, schema.translationJobDetails.sourceFileVersionId),
    )
    .where(
      and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.organizationId, input.organizationId)),
    )
    .limit(1);
  if (!job) return null;
  const { createdAt, sourcePath, sourceReadAt } = job;
  return sourcePath &&
    isPluginDocumentSourcePath(sourcePath) &&
    sourceReadAt &&
    sourceReadAt > createdAt
    ? sourceReadAt
    : createdAt;
}

/**
 * The translations of `before` for {@link changedSinceJobStarted}. One that holds what an undo of
 * this job put back counts from when that version was made, or from the start of time when there
 * was none before the job. So a retry of the job can translate the string again, but a person's
 * edit from between two runs of the job stays (undoneTranslations in internal/filetranslation).
 */
export async function dateUndoneTranslations(
  tx: DatabaseTransaction,
  input: { jobId: string; startedAt: Date | null; before: ProjectTranslationSnapshots },
): Promise<ProjectTranslationSnapshots> {
  const { jobId, startedAt, before } = input;
  const ids = [...before]
    .filter(([, row]) => changedSinceJobStarted(row, { jobId, startedAt }))
    .map(([id]) => id);
  if (ids.length === 0) return before;
  const revisions = schema.projectTranslationRevisions;
  const jobOperationId = `job:${jobId}`;
  const history = tx
    .select({
      translationId: revisions.translationId,
      createdAt: revisions.createdAt,
      byJob: sql<boolean>`${revisions.operationId} is not distinct from ${jobOperationId}`.as(
        "by_job",
      ),
      undoesJob:
        sql<boolean>`coalesce(${revisions.operationId} like 'undo:%' and lag(${revisions.operationId}) over (partition by ${revisions.translationId} order by ${revisions.createdAt}, ${revisions.id}) = ${jobOperationId}, false)`.as(
          "undoes_job",
        ),
      latest:
        sql<boolean>`row_number() over (partition by ${revisions.translationId} order by ${revisions.createdAt} desc, ${revisions.id} desc) = 1`.as(
          "latest",
        ),
    })
    .from(revisions)
    .where(inArray(revisions.translationId, ids))
    .as("history");
  const undone = await tx
    .select({
      translationId: history.translationId,
      madeAt:
        sql`max(${history.createdAt}) filter (where not ${history.byJob} and not ${history.undoesJob})`
          .mapWith(revisions.createdAt)
          .as("made_at"),
    })
    .from(history)
    .groupBy(history.translationId)
    .having(sql`bool_or(${history.latest} and ${history.undoesJob})`);
  const dated: ProjectTranslationSnapshots = new Map(before);
  for (const { translationId, madeAt } of undone) {
    const row = before.get(translationId);
    if (row) dated.set(translationId, { ...row, updatedAt: madeAt ?? new Date(0) });
  }
  return dated;
}

export async function writeProjectTranslations<T>(
  database: DatabaseClient,
  scope: ProjectTranslationWriteInput,
  write: (tx: DatabaseTransaction, before: ProjectTranslationSnapshots) => Promise<T>,
): Promise<T> {
  return database.transaction(async (tx) => {
    await tagSyncChanges(tx, {
      actor: scope.actor,
      operationId: scope.operationId,
      bulk: scope.bulk,
    });
    await lockProjectTranslationKeys(tx, scope);
    const before = await snapshotProjectTranslations(tx, scope);
    return write(tx, before);
  });
}

async function lockProjectTranslationKeys(
  tx: DatabaseTransaction,
  scope: ProjectTranslationWriteScope,
) {
  const keyIds = [...new Set(scope.translationKeyIds)];
  if (keyIds.length === 0) return;
  // Id order matches go-svc's key locks, so two writers covering the same keys cannot deadlock.
  await tx
    .select({ id: schema.projectTranslationKeys.id })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, scope.organizationId),
        inArray(schema.projectTranslationKeys.id, keyIds),
      ),
    )
    .orderBy(schema.projectTranslationKeys.id)
    .for("no key update");
}

async function snapshotProjectTranslations(
  database: DatabaseClient,
  input: ProjectTranslationWriteScope,
): Promise<ProjectTranslationSnapshots> {
  const snapshots: ProjectTranslationSnapshots = new Map();
  if (input.translationKeyIds.length === 0 || input.targetLocales.length === 0) {
    return snapshots;
  }
  const rows = await database
    .select({
      ...projectTranslationRevisionColumns,
      updatedAt: schema.projectTranslations.updatedAt,
    })
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        inArray(schema.projectTranslations.translationKeyId, [...new Set(input.translationKeyIds)]),
        inArray(schema.projectTranslations.targetLocale, [...new Set(input.targetLocales)]),
      ),
    );
  for (const row of rows) {
    snapshots.set(row.id, row);
  }
  return snapshots;
}

/**
 * Appends a revision for each saved translation whose text or status changed. The first time a
 * translation with no history changes, its earlier state is kept as a baseline revision so the
 * edit can be undone. Call it inside `writeProjectTranslations`. A failure throws so the whole
 * write rolls back: restore and undo treat the latest revision as the current value, so a
 * translation change without its revision could be overwritten without a conflict.
 *
 * @returns the new revision id for each changed translation id.
 */
export async function recordProjectTranslationRevisions(
  tx: DatabaseTransaction,
  input: {
    before: ProjectTranslationSnapshots;
    saved: ProjectTranslationRevisionSource[];
    actor?: TranslationRevisionActor;
    operationId?: string | null;
    /** QA checks run on each saved translation's text, keyed by translation id. */
    qaChecks?: ReadonlyMap<string, TranslationRevisionQaCheck>;
  },
): Promise<Map<string, string>> {
  const revisionIds = new Map<string, string>();
  const changed = input.saved.filter((row) => {
    const before = input.before.get(row.id);
    return !before || before.text !== row.text || before.status !== row.status;
  });
  if (changed.length === 0) {
    return revisionIds;
  }
  try {
    const existingIds = changed.filter((row) => input.before.has(row.id)).map((row) => row.id);
    const withHistory = new Set<string>();
    if (existingIds.length > 0) {
      const rows = await tx
        .selectDistinct({ translationId: schema.projectTranslationRevisions.translationId })
        .from(schema.projectTranslationRevisions)
        .where(inArray(schema.projectTranslationRevisions.translationId, existingIds));
      for (const row of rows) withHistory.add(row.translationId);
    }
    const baselines = existingIds.flatMap((id) => {
      const before = input.before.get(id);
      if (!before || withHistory.has(id)) return [];
      // A baseline belongs to no operation, so undoing the write that follows it (even a retry
      // of the job that wrote the baseline's text) finds the baseline as the earlier state.
      return [
        {
          ...revisionValues(before, revisionActorForProvenance(before.provenance)),
          operationId: null,
          createdAt: before.updatedAt,
        },
      ];
    });
    if (baselines.length > 0) {
      await tx.insert(schema.projectTranslationRevisions).values(baselines);
    }
    const inserted = await tx
      .insert(schema.projectTranslationRevisions)
      .values(
        changed.map((row) => ({
          ...revisionValues(row, input.actor ?? revisionActorForProvenance(row.provenance)),
          operationId: input.operationId ?? defaultOperationId(row),
          qaCheck: input.qaChecks?.get(row.id) ?? null,
          createdAt: sql`clock_timestamp()`,
        })),
      )
      .returning({
        id: schema.projectTranslationRevisions.id,
        translationId: schema.projectTranslationRevisions.translationId,
      });
    for (const row of inserted) revisionIds.set(row.translationId, row.id);
  } catch (error) {
    logger.error(
      { error, translationCount: changed.length },
      "failed to record project translation revisions",
    );
    throw error;
  }
  return revisionIds;
}

function revisionValues(row: ProjectTranslationRevisionSource, actor: TranslationRevisionActor) {
  return {
    organizationId: row.organizationId,
    projectId: row.projectId,
    translationId: row.id,
    translationKeyId: row.translationKeyId,
    targetLocale: row.targetLocale,
    text: row.text,
    status: row.status,
    provenance: row.provenance,
    origin: row.origin,
    sourceJobId: row.sourceJobId,
    actorKind: actor.actorKind,
    actorUserId: actor.actorUserId,
  };
}
