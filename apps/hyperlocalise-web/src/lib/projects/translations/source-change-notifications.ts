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
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { insertNotifications } from "@/lib/notifications/insert-notifications";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { filterAssignableAssigneeUserIds } from "@/lib/projects/issue-sheet/issue-sheet-assignee";
import { listOpenFileTasksOfStrings } from "@/lib/projects/jobs/task-access";
import { isActiveOrganizationMembership } from "@/lib/workos/constants";

const logger = createLogger("source-change-notifications");

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
/** How far back a run looks, so one that failed or was skipped is made up for by the next. */
const LOOKBACK_MS = 24 * HOUR_MS;
/** Changes that keep coming, such as someone editing string after string, are told of once. */
const QUIET_MS = 10 * MINUTE_MS;
/** A project whose source never rests still tells people after this long. */
const MAX_WAIT_MS = 2 * HOUR_MS;
/** Paths kept with a notification, which narrow the editor to those files. */
const MAX_SOURCE_PATHS = 20;
/** Strings read by one statement. A large upload sends tens of thousands back to review at once. */
const READ_BATCH_SIZE = 2000;

/** Strings of one file and language that went back to review within the same second. */
type SourceChange = {
  organizationId: string;
  projectId: string;
  projectName: string;
  branch: string;
  targetLocale: string;
  sourcePath: string | null;
  /** Who wrote the translations, or null when no person did. */
  translatorUserId: string | null;
  /** Who approved them. */
  approverUserId: string | null;
  /** Who changed the source text, where that is recorded. */
  changedByUserId: string | null;
  changedAt: Date;
  stringCount: number;
  /** One of the strings, and its key. */
  translationKeyId: string;
  key: string;
};

type Recipient = { userId: string; jobId: string | null };

/**
 * Strings that were approved and are in review again because their source text changed. Every
 * writer of source text (uploads, syncs, branch merges, the editor, in the web app and in go-svc)
 * records that move as a revision: approved, then needs_review with the same text.
 */
async function listSourceChanges(
  database: DatabaseClient,
  since: Date,
  batchSize: number,
): Promise<SourceChange[]> {
  const changes = new Map<string, SourceChange>();
  // A cursor, because one upload gives all its strings the same `updated_at`, so pages by time
  // would sort them again for every page. Only the groups are kept in memory.
  await database.transaction(async (tx) => {
    await tx.execute(sql`
      declare changed_translations no scroll cursor for
      select id from project_translations
      where source_outdated and status = 'needs_review'
        and updated_at > ${since.toISOString()}::timestamptz`);
    for (;;) {
      const { rows } = await tx.execute<{ id: string }>(
        sql.raw(`fetch forward ${batchSize} from changed_translations`),
      );
      if (rows.length === 0) break;
      const ids = rows.map(({ id }) => id);
      for (const change of await readSourceChanges(tx, ids, since)) {
        const groupKey = JSON.stringify([
          change.projectId,
          change.branch,
          change.targetLocale,
          change.sourcePath,
          change.translatorUserId,
          change.approverUserId,
          change.changedByUserId,
          change.changedAt,
        ]);
        const known = changes.get(groupKey);
        if (known) known.stringCount += change.stringCount;
        else changes.set(groupKey, change);
      }
      if (rows.length < batchSize) break;
    }
    await tx.execute(sql`close changed_translations`);
  });
  return [...changes.values()].toSorted(
    (a, b) =>
      a.changedAt.getTime() - b.changedAt.getTime() || comparePaths(a.sourcePath, b.sourcePath),
  );
}

/** Alphabetical, with strings in no file last. */
function comparePaths(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

/** The changes among these translations, grouped. */
async function readSourceChanges(
  database: DatabaseClient,
  translationIds: string[],
  since: Date,
): Promise<SourceChange[]> {
  const { rows } = await database.execute<{
    organization_id: string;
    project_id: string;
    project_name: string;
    branch: string;
    target_locale: string;
    source_path: string | null;
    translator_user_id: string | null;
    approver_user_id: string | null;
    changed_by_user_id: string | null;
    changed_at: string | Date;
    string_count: number;
    translation_key_id: string;
    key: string;
  }>(sql`
    with changed as (
      select t.id, t.organization_id, t.project_id, t.translation_key_id, t.target_locale,
        moved.actor_user_id as changed_by_user_id, date_trunc('second', moved.created_at) as changed_at,
        case when approved.actor_kind = 'user' then approved.actor_user_id end as approver_user_id
      from project_translations t
      join lateral (
        select r.status, r.text, r.actor_user_id, r.created_at
        from project_translation_revisions r
        where r.translation_id = t.id
        order by r.created_at desc, r.id desc
        limit 1
      ) moved on moved.status = 'needs_review' and moved.created_at > ${since.toISOString()}::timestamptz
      join lateral (
        select r.status, r.text, r.actor_kind, r.actor_user_id
        from project_translation_revisions r
        where r.translation_id = t.id
        order by r.created_at desc, r.id desc
        offset 1 limit 1
      ) approved on approved.status = 'approved' and approved.text = moved.text
      where t.id = any(${sql.param(translationIds)}::uuid[])
        and t.source_outdated and t.status = 'needs_review'
    )
    select c.organization_id, c.project_id, p.name as project_name, k.branch_name as branch,
      c.target_locale, f.source_path, author.actor_user_id as translator_user_id, c.approver_user_id,
      c.changed_by_user_id, c.changed_at, count(*)::int as string_count,
      (array_agg(k.id order by k.position nulls last, k.id))[1] as translation_key_id,
      (array_agg(k.key order by k.position nulls last, k.id))[1] as key
    from changed c
    join projects p on p.id = c.project_id
    join project_translation_keys k on k.id = c.translation_key_id and not k.is_hidden
    left join repository_source_files f on f.id = k.repository_source_file_id
    -- The last person who changed the text, by the rule of sentBackRecipientSQL
    -- (internal/contenteditor/send-back.go). Keep them in step.
    left join lateral (
      select w.actor_user_id
      from (
        select r.actor_kind, r.actor_user_id, r.created_at, r.id,
          r.text is distinct from lag(r.text) over (order by r.created_at, r.id) as changed_text
        from project_translation_revisions r
        where r.translation_id = c.id
      ) w
      where w.changed_text and w.actor_kind = 'user' and w.actor_user_id is not null
      order by w.created_at desc, w.id desc
      limit 1
    ) author on true
    group by c.organization_id, c.project_id, p.name, k.branch_name, c.target_locale, f.id,
      f.source_path, author.actor_user_id, c.approver_user_id, c.changed_by_user_id, c.changed_at`);
  return rows.map((row) => ({
    organizationId: row.organization_id,
    projectId: row.project_id,
    projectName: row.project_name,
    branch: row.branch,
    targetLocale: row.target_locale,
    sourcePath: row.source_path,
    translatorUserId: row.translator_user_id,
    approverUserId: row.approver_user_id,
    changedByUserId: row.changed_by_user_id,
    changedAt: new Date(row.changed_at),
    stringCount: row.string_count,
    translationKeyId: row.translation_key_id,
    key: row.key,
  }));
}

/** Who can be told of a project's changes. */
type Audience = {
  /** People who can open the project. */
  withProject: Set<string>;
  /** Active members of the workspace, among the owners of open tasks. */
  members: Set<string>;
  /** Open tasks that cover a string in a language, oldest first, by `taskKey`. */
  tasks: Map<string, { id: string; ownerUserId: string | null }[]>;
};

const taskKey = (string: { translationKeyId: string; targetLocale: string }) =>
  `${string.translationKeyId}:${string.targetLocale}`;

async function loadAudience(
  database: DatabaseClient,
  { organizationId, projectId }: SourceChange,
  changes: SourceChange[],
): Promise<Audience> {
  const tasks = await listOpenFileTasksOfStrings({
    organizationId,
    projectId,
    translationKeyIds: [...new Set(changes.map((change) => change.translationKeyId))],
    targetLocales: [...new Set(changes.map((change) => change.targetLocale))],
    database,
  });
  const owners = [...new Set(tasks.flatMap(({ ownerUserId }) => ownerUserId ?? []))];
  const people = changes.flatMap((change) => [change.translatorUserId, change.approverUserId]);
  return {
    withProject: await filterAssignableAssigneeUserIds({
      organizationId,
      projectId,
      userIds: [...owners, ...people.filter((userId) => userId !== null)],
      database,
    }),
    members: await listActiveMembers(database, organizationId, owners),
    tasks: Map.groupBy(tasks, taskKey),
  };
}

/**
 * Who looks at the strings again: whoever translated them, or else the owner of an open task on
 * their file, or else whoever approved them. Null when none of them can open the strings, or the
 * translator changed the source text.
 */
function findRecipient(change: SourceChange, audience: Audience): Recipient | null {
  const { translatorUserId, approverUserId, changedByUserId } = change;
  if (translatorUserId && translatorUserId === changedByUserId) {
    return null;
  }
  const tasks = audience.tasks.get(taskKey(change)) ?? [];
  const candidates = new Set([
    translatorUserId,
    ...tasks.map((task) => task.ownerUserId),
    approverUserId,
  ]);
  for (const userId of candidates) {
    if (!userId || userId === changedByUserId) continue;
    if (audience.withProject.has(userId)) {
      return { userId, jobId: null };
    }
    // Someone in a vendor team reaches the strings through their own open task only.
    const task = tasks.find((candidate) => candidate.ownerUserId === userId);
    if (task && audience.members.has(userId)) {
      return { userId, jobId: task.id };
    }
  }
  return null;
}

async function listActiveMembers(
  database: DatabaseClient,
  organizationId: string,
  userIds: string[],
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const members = schema.organizationMemberships;
  const rows = await database
    .select({ userId: members.userId, workosMembershipId: members.workosMembershipId })
    .from(members)
    .where(and(eq(members.organizationId, organizationId), inArray(members.userId, userIds)));
  return new Set(
    rows
      .filter(({ workosMembershipId }) => isActiveOrganizationMembership(workosMembershipId))
      .map(({ userId }) => userId),
  );
}

const toldKey = (recipientUserId: string, branch?: string | null, targetLocale?: string | null) =>
  JSON.stringify([recipientUserId, branch, targetLocale]);

/** The time of the newest change each person was already told of, on each branch and language. */
async function listToldUntil(
  database: DatabaseClient,
  projectId: string,
  recipientUserIds: string[],
): Promise<Map<string, number>> {
  const notifications = schema.issueNotifications;
  const branch = sql<string | null>`${notifications.payload}->>'branch'`;
  const targetLocale = sql<string | null>`${notifications.payload}->>'targetLocale'`;
  const rows = await database
    .selectDistinctOn([notifications.recipientUserId, branch, targetLocale], {
      recipientUserId: notifications.recipientUserId,
      branch,
      targetLocale,
      changedUntil: sql<string | null>`${notifications.payload}->>'changedUntil'`,
    })
    .from(notifications)
    .where(
      and(
        inArray(notifications.recipientUserId, recipientUserIds),
        eq(notifications.projectId, projectId),
        eq(notifications.type, "source_changed"),
      ),
    )
    .orderBy(notifications.recipientUserId, branch, targetLocale, desc(notifications.createdAt));
  return new Map(
    rows.map((row) => [
      toldKey(row.recipientUserId, row.branch, row.targetLocale),
      row.changedUntil ? Date.parse(row.changedUntil) : 0,
    ]),
  );
}

/** What the notification is called: the string, or its file, or the project for several files. */
function titleOf(changes: SourceChange[], stringCount: number, paths: string[]): string {
  const [first] = changes;
  if (stringCount === 1) return first!.key;
  const inOneFile = paths.length === 1 && changes.every((change) => change.sourcePath);
  return inOneFile ? paths[0]! : first!.projectName;
}

/** Tells people of the changes in one project. Returns the ids of the new notifications. */
async function notifyProject(
  database: DatabaseClient,
  projectChanges: SourceChange[],
  now: number,
): Promise<string[]> {
  const { organizationId, projectId } = projectChanges[0]!;
  const audience = await loadAudience(database, projectChanges[0]!, projectChanges);
  const batches = new Map<string, { recipient: Recipient; changes: SourceChange[] }>();
  for (const change of projectChanges) {
    const recipient = findRecipient(change, audience);
    if (!recipient) continue;
    const batchKey = JSON.stringify([
      recipient.userId,
      recipient.jobId,
      projectId,
      change.branch,
      change.targetLocale,
    ]);
    const batch = batches.get(batchKey) ?? { recipient, changes: [] };
    batch.changes.push(change);
    batches.set(batchKey, batch);
  }
  if (batches.size === 0) return [];

  const recipientIds = new Set([...batches.values()].map(({ recipient }) => recipient.userId));
  const toldUntil = await listToldUntil(database, projectId, [...recipientIds]);
  const rows: (typeof schema.issueNotifications.$inferInsert)[] = [];
  for (const [batchKey, { recipient, changes: found }] of batches) {
    const { branch, targetLocale } = found[0]!;
    const told = toldUntil.get(toldKey(recipient.userId, branch, targetLocale)) ?? 0;
    const fresh = found.filter((change) => change.changedAt.getTime() > told);
    if (fresh.length === 0) continue;
    // In order of time.
    const newest = fresh.at(-1)!.changedAt.getTime();
    if (newest > now - QUIET_MS && fresh[0]!.changedAt.getTime() > now - MAX_WAIT_MS) continue;

    const stringCount = fresh.reduce((total, change) => total + change.stringCount, 0);
    const paths = [...new Set(fresh.flatMap(({ sourcePath }) => sourcePath ?? []))];
    // Strings in no file have no path to narrow the editor to, and too many paths make a long link.
    const narrows =
      paths.length <= MAX_SOURCE_PATHS && fresh.every((change) => change.sourcePath !== null);
    rows.push({
      organizationId,
      projectId,
      jobId: recipient.jobId,
      recipientUserId: recipient.userId,
      type: "source_changed",
      dedupeKey: `source_changed:${batchKey}:${newest}`,
      payload: {
        issueTitle: titleOf(fresh, stringCount, paths),
        projectId,
        stringCount,
        branch,
        targetLocale,
        targetLocales: [targetLocale],
        changedUntil: new Date(newest).toISOString(),
        ...(narrows ? { sourcePaths: paths } : {}),
        ...(stringCount === 1 ? { translationKeyId: fresh[0]!.translationKeyId } : {}),
      },
    });
  }
  return insertNotifications(database, rows);
}

/**
 * Tells people that approved strings of theirs are in review again because the source text changed:
 * one notification for each person, language and branch, however many strings and files changed.
 * Safe to run often. Each change is told of once.
 */
export async function runSourceChangeSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
  /** How many strings one statement reads; defaults to `READ_BATCH_SIZE`. */
  batchSize?: number;
}): Promise<{ considered: number; notified: number }> {
  const now = (input?.now ?? new Date()).getTime();
  const database = input?.database ?? db;
  const changes = await listSourceChanges(
    database,
    new Date(now - LOOKBACK_MS),
    input?.batchSize ?? READ_BATCH_SIZE,
  );

  const notificationIds: string[] = [];
  for (const [projectId, found] of Map.groupBy(changes, (change) => change.projectId)) {
    try {
      notificationIds.push(...(await notifyProject(database, found, now)));
    } catch (error) {
      logger.warn(
        { projectId, error: error instanceof Error ? error.name : "unknown" },
        "source change notifications failed",
      );
    }
  }

  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { considered: changes.length, notified: notificationIds.length };
}
