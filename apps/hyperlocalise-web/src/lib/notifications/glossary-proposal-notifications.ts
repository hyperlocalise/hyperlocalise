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
import { createLogger } from "@/lib/log";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

import { listOperators } from "./workspace-operators";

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

/** Brings the notifications of one glossary up to date. Returns the ids of new ones. */
async function notifyReviewers(
  database: DatabaseClient,
  queue: ReviewQueue,
  now: Date,
): Promise<string[]> {
  const { glossaryId, organizationId, name, waiting, newestByProposer } = queue;
  const notifications = schema.issueNotifications;
  const aboutQueue = and(
    eq(notifications.glossaryId, glossaryId),
    eq(notifications.type, "glossary_proposals_waiting"),
  );
  const latest = await database
    .selectDistinctOn([notifications.recipientUserId], {
      id: notifications.id,
      recipientUserId: notifications.recipientUserId,
      readAt: notifications.readAt,
      payload: notifications.payload,
    })
    .from(notifications)
    .where(aboutQueue)
    .orderBy(notifications.recipientUserId, desc(notifications.createdAt));

  const reviewers = waiting > 0 ? await listOperators(database, organizationId) : [];
  const reviewerIds = new Set(reviewers.map(({ userId }) => userId));
  // Nothing waits any more, or it no longer waits for them.
  const settled = latest.filter(
    ({ readAt, recipientUserId }) => !readAt && !reviewerIds.has(recipientUserId),
  );
  if (settled.length > 0) {
    await database
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          inArray(
            notifications.id,
            settled.map(({ id }) => id),
          ),
          isNull(notifications.readAt),
        ),
      );
  }

  const created: string[] = [];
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
      if (!isNew && last.payload.proposalCount === waiting) continue;
      await database
        .update(notifications)
        .set({ payload, ...(isNew ? { createdAt: now } : {}) })
        .where(and(eq(notifications.id, last.id), isNull(notifications.readAt)));
      continue;
    }
    if (!isNew || newest <= now.getTime() - LOOKBACK_MS) continue;
    const inserted = await database
      .insert(notifications)
      .values({
        organizationId,
        recipientUserId: userId,
        glossaryId,
        type: "glossary_proposals_waiting",
        dedupeKey: `glossary_proposals_waiting:${glossaryId}:${newest}`,
        payload,
        createdAt: now,
      })
      .onConflictDoNothing({ target: [notifications.recipientUserId, notifications.dedupeKey] })
      .returning({ id: notifications.id });
    created.push(...inserted.map(({ id }) => id));
  }
  return created;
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
  const notificationIds: string[] = [];
  for (const queue of queues) {
    try {
      notificationIds.push(...(await notifyReviewers(database, queue, now)));
    } catch (error) {
      logger.warn(
        { glossaryId: queue.glossaryId, error: error instanceof Error ? error.name : "unknown" },
        "glossary proposal notification failed",
      );
    }
  }
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { queues: queues.length, notified: notificationIds.length };
}
