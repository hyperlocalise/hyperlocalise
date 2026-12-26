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
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { IssueNotificationPayload } from "@/lib/database/schema/issue-sheet";
import { createLogger } from "@/lib/log";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

import { insertNotifications } from "./insert-notifications";
import { listOperatorsByOrganization, type Operators } from "./workspace-operators";

const logger = createLogger("glossary-proposal-notifications");

/** How far back a sweep looks, so one that failed or was skipped is made up for by the next. */
const LOOKBACK_MS = 24 * 60 * 60 * 1000;

type ReviewQueue = {
  glossaryId: string;
  organizationId: string;
  name: string;
  /** How many proposals wait, as the glossary's review queue counts them. */
  waiting: number;
  /** When each person last proposed a term that still waits. */
  newestByProposer: { userId: string | null; at: number }[];
};

/**
 * The review queues of glossaries with a recent proposal, and of those someone has an unread
 * notification about, which may be shorter or empty by now. The rows are those of
 * `glossaryOpenProposalSQL` (apps/go-svc/glossary-proposals.go). Keep them in step.
 */
async function listReviewQueues(database: DatabaseClient, since: Date): Promise<ReviewQueue[]> {
  const { rows } = await database.execute<{
    glossary_id: string;
    organization_id: string;
    name: string;
    proposer_id: string | null;
    waiting: number;
    newest: string | Date | null;
  }>(sql`
    with candidates as (
      select glossary_id from glossary_terms
      where review_status = 'proposed' and archived_at is null and proposal_source is not null
        and created_at > ${since.toISOString()}::timestamptz
      union
      select glossary_id from issue_notifications
      where glossary_id is not null and type = 'glossary_proposals_waiting' and read_at is null
    )
    select g.id as glossary_id, g.organization_id, g.name, waiting.created_by_user_id as proposer_id,
      count(waiting.id)::int as waiting,
      date_trunc('milliseconds', max(waiting.created_at) filter (where waiting.proposal_source is not null)) as newest
    from candidates
    join glossaries g on g.id = candidates.glossary_id
    left join lateral (
      select t.id, t.created_by_user_id, t.created_at, t.proposal_source
      from glossary_terms t
      join glossary_concepts c on c.id = t.concept_id
      where t.glossary_id = g.id and g.status <> 'archived'
        and t.archived_at is null and c.archived_at is null and t.review_status = 'proposed'
        and not (t.locale = g.source_locale and c.review_status = 'proposed' and exists (
          select 1 from glossary_terms o
          where o.concept_id = t.concept_id and o.archived_at is null
            and o.review_status = 'proposed' and o.locale <> g.source_locale
        ))
    ) waiting on true
    group by g.id, waiting.created_by_user_id`);

  const queues = new Map<string, ReviewQueue>();
  for (const row of rows) {
    const queue = queues.get(row.glossary_id) ?? {
      glossaryId: row.glossary_id,
      organizationId: row.organization_id,
      name: row.name,
      waiting: 0,
      newestByProposer: [],
    };
    queue.waiting += row.waiting;
    if (row.newest) {
      queue.newestByProposer.push({
        userId: row.proposer_id,
        at: new Date(row.newest).getTime(),
      });
    }
    queues.set(row.glossary_id, queue);
  }
  return [...queues.values()];
}

type QueueNotification = Awaited<ReturnType<typeof listLatestNotifications>>[number];

/** The newest notification of each person about each of the glossaries. */
function listLatestNotifications(database: DatabaseClient, glossaryIds: string[]) {
  const notifications = schema.issueNotifications;
  return database
    .selectDistinctOn([notifications.glossaryId, notifications.recipientUserId], {
      id: notifications.id,
      glossaryId: notifications.glossaryId,
      recipientUserId: notifications.recipientUserId,
      readAt: notifications.readAt,
      payload: notifications.payload,
    })
    .from(notifications)
    .where(
      and(
        inArray(notifications.glossaryId, glossaryIds),
        eq(notifications.type, "glossary_proposals_waiting"),
      ),
    )
    .orderBy(
      notifications.glossaryId,
      notifications.recipientUserId,
      desc(notifications.createdAt),
    );
}

type QueueChanges = {
  /** Unread notifications about nothing that waits for the person any more. */
  settledIds: string[];
  /** Unread notifications that say something else now, `isNew` when more was proposed. */
  updates: { id: string; payload: IssueNotificationPayload; isNew: boolean }[];
  inserts: (typeof schema.issueNotifications.$inferInsert)[];
};

/** What must change for the notifications of one glossary to be up to date. */
function changesOf(
  { glossaryId, organizationId, name, waiting, newestByProposer }: ReviewQueue,
  latest: QueueNotification[],
  operators: Operators,
  now: Date,
): QueueChanges {
  const reviewerIds = new Set(waiting > 0 ? operators.map(({ userId }) => userId) : []);
  const changes: QueueChanges = {
    settledIds: latest
      .filter(({ readAt, recipientUserId }) => !readAt && !reviewerIds.has(recipientUserId))
      .map(({ id }) => id),
    updates: [],
    inserts: [],
  };

  for (const userId of reviewerIds) {
    const last = latest.find(({ recipientUserId }) => recipientUserId === userId);
    const toldUntil = last?.payload.changedUntil ? Date.parse(last.payload.changedUntil) : 0;
    // A reviewer does not hear of their own proposals.
    const newest = Math.max(
      0,
      ...newestByProposer.filter((proposer) => proposer.userId !== userId).map(({ at }) => at),
    );
    const isNew = newest > toldUntil;
    const payload = {
      issueTitle: name,
      glossaryId,
      proposalCount: waiting,
      changedUntil: new Date(Math.max(newest, toldUntil)).toISOString(),
    };

    if (last && !last.readAt) {
      if (isNew || last.payload.proposalCount !== waiting) {
        changes.updates.push({ id: last.id, payload, isNew });
      }
      continue;
    }
    if (!isNew || newest <= now.getTime() - LOOKBACK_MS) continue;
    changes.inserts.push({
      organizationId,
      recipientUserId: userId,
      glossaryId,
      type: "glossary_proposals_waiting",
      dedupeKey: `glossary_proposals_waiting:${glossaryId}:${newest}`,
      payload,
      createdAt: now,
    });
  }
  return changes;
}

/** Brings the notifications of one workspace's glossaries up to date. Returns the ids of new ones. */
async function notifyReviewers(
  database: DatabaseClient,
  queues: ReviewQueue[],
  operators: Operators,
  now: Date,
): Promise<string[]> {
  const notifications = schema.issueNotifications;
  const latest = Map.groupBy(
    await listLatestNotifications(
      database,
      queues.map(({ glossaryId }) => glossaryId),
    ),
    ({ glossaryId }) => glossaryId,
  );
  const changes = queues.map((queue) =>
    changesOf(queue, latest.get(queue.glossaryId) ?? [], operators, now),
  );

  const settledIds = changes.flatMap((change) => change.settledIds);
  if (settledIds.length > 0) {
    await database
      .update(notifications)
      .set({ readAt: now })
      .where(and(inArray(notifications.id, settledIds), isNull(notifications.readAt)));
  }

  const updates = changes.flatMap((change) => change.updates);
  if (updates.length > 0) {
    await database.execute(sql`
      update issue_notifications n
      set payload = changed.payload,
        created_at = case when changed."isNew" then ${now.toISOString()}::timestamptz else n.created_at end
      from jsonb_to_recordset(${JSON.stringify(updates)}::jsonb)
        as changed(id uuid, payload jsonb, "isNew" boolean)
      where n.id = changed.id and n.read_at is null`);
  }

  return insertNotifications(
    database,
    changes.flatMap((change) => change.inserts),
  );
}

/**
 * Tells the people who review a glossary that term proposals wait: one unread notification for each
 * glossary, which keeps count and is read once nothing waits. Terms are proposed from the glossary,
 * the editor, QA and imports, so this looks at the queues themselves.
 */
export async function runGlossaryProposalSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
}): Promise<{ queues: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;
  const queues = await listReviewQueues(database, new Date(now.getTime() - LOOKBACK_MS));
  if (queues.length === 0) return { queues: 0, notified: 0 };

  const byOrganization = Map.groupBy(queues, ({ organizationId }) => organizationId);
  const operators = await listOperatorsByOrganization(database, [...byOrganization.keys()]);
  const notificationIds: string[] = [];
  for (const [organizationId, waiting] of byOrganization) {
    try {
      const people = operators.get(organizationId) ?? [];
      notificationIds.push(...(await notifyReviewers(database, waiting, people, now)));
    } catch (error) {
      logger.warn(
        { organizationId, error: error instanceof Error ? error.name : "unknown" },
        "glossary proposal notifications failed",
      );
    }
  }
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { queues: queues.length, notified: notificationIds.length };
}
