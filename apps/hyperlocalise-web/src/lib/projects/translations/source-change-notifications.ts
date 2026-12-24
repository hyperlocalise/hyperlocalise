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
import { and, desc, eq, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { issueNotificationService } from "@/lib/projects/issue-sheet/issue-notification-service";
import { userHasIssueProjectAccess } from "@/lib/projects/issue-sheet/issue-sheet-assignee";
import { listOpenFileTasksOfString } from "@/lib/projects/jobs/task-access";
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
async function listSourceChanges(database: DatabaseClient, since: Date): Promise<SourceChange[]> {
  const sinceSql = sql`${since.toISOString()}::timestamptz`;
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
      ) moved on moved.status = 'needs_review' and moved.created_at > ${sinceSql}
      join lateral (
        select r.status, r.text, r.actor_kind, r.actor_user_id
        from project_translation_revisions r
        where r.translation_id = t.id
        order by r.created_at desc, r.id desc
        offset 1 limit 1
      ) approved on approved.status = 'approved' and approved.text = moved.text
      where t.source_outdated and t.status = 'needs_review' and t.updated_at > ${sinceSql}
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
      f.source_path, author.actor_user_id, c.approver_user_id, c.changed_by_user_id, c.changed_at
    order by c.changed_at, f.source_path`);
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

/**
 * Who looks at the strings again: whoever translated them, or else the owner of an open task on
 * their file, or else whoever approved them. Null when none of them can open the strings, or the
 * translator changed the source text.
 */
async function findRecipient(
  database: DatabaseClient,
  change: SourceChange,
): Promise<Recipient | null> {
  const { organizationId, projectId, translatorUserId, approverUserId, changedByUserId } = change;
  if (translatorUserId && translatorUserId === changedByUserId) {
    return null;
  }
  const tasks = await listOpenFileTasksOfString({ ...change, database });
  const candidates = new Set([
    translatorUserId,
    ...tasks.map((task) => task.ownerUserId),
    approverUserId,
  ]);
  for (const userId of candidates) {
    if (!userId || userId === changedByUserId) continue;
    if (await userHasIssueProjectAccess({ organizationId, projectId, userId, database })) {
      return { userId, jobId: null };
    }
    // Someone in a vendor team reaches the strings through their own open task only.
    const task = tasks.find((candidate) => candidate.ownerUserId === userId);
    if (task && (await isActiveMember(database, organizationId, userId))) {
      return { userId, jobId: task.id };
    }
  }
  return null;
}

async function isActiveMember(database: DatabaseClient, organizationId: string, userId: string) {
  const members = schema.organizationMemberships;
  const [member] = await database
    .select({ workosMembershipId: members.workosMembershipId })
    .from(members)
    .where(and(eq(members.organizationId, organizationId), eq(members.userId, userId)))
    .limit(1);
  return member !== undefined && isActiveOrganizationMembership(member.workosMembershipId);
}

/** The time of the newest change the person was already told of, on this branch and language. */
async function lastToldOf(
  database: DatabaseClient,
  recipientUserId: string,
  { projectId, branch, targetLocale }: SourceChange,
): Promise<number> {
  const notifications = schema.issueNotifications;
  const [last] = await database
    .select({ payload: notifications.payload })
    .from(notifications)
    .where(
      and(
        eq(notifications.recipientUserId, recipientUserId),
        eq(notifications.projectId, projectId),
        eq(notifications.type, "source_changed"),
        sql`${notifications.payload}->>'branch' = ${branch}`,
        sql`${notifications.payload}->>'targetLocale' = ${targetLocale}`,
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(1);
  return last?.payload.changedUntil ? Date.parse(last.payload.changedUntil) : 0;
}

/** What the notification is called: the string, or its file, or the project for several files. */
function titleOf(changes: SourceChange[], stringCount: number, paths: string[]): string {
  const [first] = changes;
  if (stringCount === 1) return first!.key;
  const inOneFile = paths.length === 1 && changes.every((change) => change.sourcePath);
  return inOneFile ? paths[0]! : first!.projectName;
}

/**
 * Tells people that approved strings of theirs are in review again because the source text changed:
 * one notification for each person, language and branch, however many strings and files changed.
 * Safe to run often. Each change is told of once.
 */
export async function runSourceChangeSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
}): Promise<{ considered: number; notified: number }> {
  const now = (input?.now ?? new Date()).getTime();
  const database = input?.database ?? db;
  const changes = await listSourceChanges(database, new Date(now - LOOKBACK_MS));

  const recipients = new Map<string, Promise<Recipient | null>>();
  const batches = new Map<string, { recipient: Recipient; changes: SourceChange[] }>();
  for (const change of changes) {
    // Uploads change many strings of one file for the same people.
    const who = [
      change.projectId,
      change.branch,
      change.targetLocale,
      change.sourcePath,
      change.translatorUserId,
      change.approverUserId,
      change.changedByUserId,
    ];
    const whoKey = JSON.stringify(who);
    const pending = recipients.get(whoKey) ?? findRecipient(database, change);
    recipients.set(whoKey, pending);
    const recipient = await pending.catch((error: unknown) => {
      logger.warn(
        { projectId: change.projectId, error: error instanceof Error ? error.name : "unknown" },
        "source change recipient lookup failed",
      );
      return null;
    });
    if (!recipient) continue;
    const batchKey = JSON.stringify([
      recipient.userId,
      recipient.jobId,
      change.projectId,
      change.branch,
      change.targetLocale,
    ]);
    const batch = batches.get(batchKey) ?? { recipient, changes: [] };
    batch.changes.push(change);
    batches.set(batchKey, batch);
  }

  const notificationIds: string[] = [];
  for (const [batchKey, { recipient, changes: found }] of batches) {
    try {
      const toldUntil = await lastToldOf(database, recipient.userId, found[0]!);
      const fresh = found.filter((change) => change.changedAt.getTime() > toldUntil);
      if (fresh.length === 0) continue;
      const times = fresh.map((change) => change.changedAt.getTime());
      const newest = Math.max(...times);
      if (newest > now - QUIET_MS && Math.min(...times) > now - MAX_WAIT_MS) continue;

      const first = fresh[0]!;
      const stringCount = fresh.reduce((total, change) => total + change.stringCount, 0);
      const paths = [...new Set(fresh.flatMap(({ sourcePath }) => sourcePath ?? []))];
      // Strings in no file have no path to narrow the editor to, and too many paths make a long link.
      const narrows =
        paths.length <= MAX_SOURCE_PATHS && fresh.every((change) => change.sourcePath !== null);
      const ids = await issueNotificationService.notifySourceChanged({
        organizationId: first.organizationId,
        projectId: first.projectId,
        jobId: recipient.jobId,
        recipientUserId: recipient.userId,
        dedupeKey: `source_changed:${batchKey}:${newest}`,
        payload: {
          issueTitle: titleOf(fresh, stringCount, paths),
          projectId: first.projectId,
          stringCount,
          branch: first.branch,
          targetLocale: first.targetLocale,
          targetLocales: [first.targetLocale],
          changedUntil: new Date(newest).toISOString(),
          ...(narrows ? { sourcePaths: paths } : {}),
          ...(stringCount === 1 ? { translationKeyId: first.translationKeyId } : {}),
        },
        database,
      });
      notificationIds.push(...ids);
    } catch (error) {
      logger.warn(
        {
          projectId: found[0]!.projectId,
          error: error instanceof Error ? error.name : "unknown",
        },
        "source change notification failed",
      );
    }
  }

  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { considered: changes.length, notified: notificationIds.length };
}
