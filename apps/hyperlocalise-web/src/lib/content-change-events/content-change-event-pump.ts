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
import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import {
  enqueueWebhookDeliveries,
  type OutboundWebhookEvent,
} from "@/lib/outbound-webhooks/webhook-deliveries";

import {
  CONTENT_PROGRESS_EVENT_TYPES,
  isContentProgressInputEventType,
  toContentChangeEventPayload,
  type ContentChangeEventRecord,
} from "./content-change-events-contract";
import {
  checkContentProgress,
  contentProgressScopeKey,
  type ContentProgressScope,
} from "./content-progress";

const logger = createLogger("content-change-events");

// Longer than the cron function can run (300s), so a slow tick never overlaps the next.
const EVENT_CLAIM_LEASE_MS = 6 * 60_000;
/** Claims after which an event that keeps failing to fan out is given up, so it cannot block. */
export const CONTENT_CHANGE_EVENT_MAX_CLAIMS = 10;
export const CONTENT_CHANGE_EVENT_RETENTION_MS = 30 * 24 * 60 * 60_000;
/** Progress checks a tick runs at most; the rest wait for the scope's next change. */
const MAX_PROGRESS_CHECKS_PER_TICK = 200;
const PRUNE_BATCH_SIZE = 1_000;

type ContentChangeEventRow = typeof schema.contentChangeEvents.$inferSelect;

export function toContentChangeEventRecord(row: ContentChangeEventRow): ContentChangeEventRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    projectId: row.projectId,
    type: row.type,
    branchName: row.branchName,
    fileId: row.repositorySourceFileId,
    fileVersionId: row.sourceFileVersionId,
    locale: row.targetLocale,
    entityIds: row.entityIds,
    stringIds: row.translationKeyIds,
    occurredAt: row.occurredAt,
  };
}

export function toOutboundWebhookEvent(event: ContentChangeEventRecord): OutboundWebhookEvent {
  return {
    id: event.id,
    organizationId: event.organizationId,
    projectId: event.projectId,
    type: event.type,
    payload: toContentChangeEventPayload(event),
  };
}

/** Leases the oldest undispatched events. Rows another tick holds are skipped, not waited on. */
async function claimContentChangeEvents(
  limit: number,
  now: Date,
  organizationId?: string,
): Promise<ContentChangeEventRow[]> {
  const pending = db
    .select({ id: schema.contentChangeEvents.id })
    .from(schema.contentChangeEvents)
    .where(
      and(
        organizationId ? eq(schema.contentChangeEvents.organizationId, organizationId) : undefined,
        isNull(schema.contentChangeEvents.dispatchedAt),
        sql`(${schema.contentChangeEvents.claimedUntil} IS NULL OR ${schema.contentChangeEvents.claimedUntil} <= ${now})`,
      ),
    )
    .orderBy(schema.contentChangeEvents.occurredAt)
    .limit(limit)
    .for("update", { skipLocked: true });

  const rows = await db
    .update(schema.contentChangeEvents)
    .set({
      claimedUntil: new Date(now.getTime() + EVENT_CLAIM_LEASE_MS),
      claimAttempts: sql`${schema.contentChangeEvents.claimAttempts} + 1`,
    })
    .where(inArray(schema.contentChangeEvents.id, pending))
    .returning();
  return rows.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
}

async function markDispatched(eventId: string, now: Date, abandoned = false) {
  await db
    .update(schema.contentChangeEvents)
    .set({
      dispatchedAt: now,
      claimedUntil: null,
      ...(abandoned ? { abandonedAt: now } : {}),
    })
    .where(eq(schema.contentChangeEvents.id, eventId));
}

/**
 * The projects (by `organizationId:projectId`) that an enabled endpoint watches for progress
 * events, among those the events name, with each project's target locales.
 */
async function projectsWatchingProgress(
  events: ContentChangeEventRecord[],
): Promise<Map<string, string[]>> {
  const watched = new Map<string, string[]>();
  const projectIds = [...new Set(events.map((event) => event.projectId))];
  if (projectIds.length === 0) {
    return watched;
  }
  const result = await db.execute<{
    organization_id: string;
    project_id: string;
    target_locales: unknown;
  }>(sql`
    SELECT p.organization_id, p.id AS project_id, p.target_locales
    FROM projects p
    WHERE p.id IN (${sql.join(
      projectIds.map((id) => sql`${id}`),
      sql`, `,
    )})
      AND EXISTS (
        SELECT 1 FROM webhook_endpoints e
        WHERE e.organization_id = p.organization_id
          AND e.disabled_at IS NULL
          AND (e.project_id IS NULL OR e.project_id = p.id)
          AND e.event_types ?| ${sql.raw(
            `ARRAY[${CONTENT_PROGRESS_EVENT_TYPES.map((type) => `'${type}'`).join(", ")}]`,
          )}
      )`);
  for (const row of result.rows) {
    const locales = Array.isArray(row.target_locales)
      ? row.target_locales.filter((locale): locale is string => typeof locale === "string")
      : [];
    watched.set(`${row.organization_id}:${row.project_id}`, locales);
  }
  return watched;
}

/**
 * The files and project branches, per locale, whose progress the events may have moved. A
 * string event names no locale, so it is checked in every target locale of the project.
 */
export function contentProgressScopesFor(
  events: ContentChangeEventRecord[],
  watched: Map<string, string[]>,
): ContentProgressScope[] {
  const scopes = new Map<string, ContentProgressScope>();
  for (const event of events) {
    if (!isContentProgressInputEventType(event.type)) {
      continue;
    }
    const targetLocales = watched.get(`${event.organizationId}:${event.projectId}`);
    if (!targetLocales) {
      continue;
    }
    const locales = event.locale ? [event.locale] : targetLocales;
    const branchName = event.branchName ?? "main";
    for (const locale of locales) {
      const fileIds = event.fileId ? [event.fileId, null] : [null];
      for (const fileId of fileIds) {
        const scope = {
          organizationId: event.organizationId,
          projectId: event.projectId,
          branchName,
          fileId,
          locale,
        };
        scopes.set(contentProgressScopeKey(scope), scope);
      }
    }
  }
  return [...scopes.values()];
}

export type DispatchContentChangeEventsResult = {
  claimed: number;
  dispatched: number;
  failed: number;
  abandoned: number;
  webhookDeliveries: number;
  /** Progress events written (`file.translated` and the rest); they are sent on the next tick. */
  progressEvents: number;
};

/** Fans claimed content changes out to matching webhook endpoints and checks progress. */
export async function dispatchContentChangeEvents(input?: {
  limit?: number;
  now?: Date;
  /** Only this workspace's events, for replays and tests; every workspace when unset. */
  organizationId?: string;
  enqueueWebhooks?: typeof enqueueWebhookDeliveries;
  checkProgress?: typeof checkContentProgress;
}): Promise<DispatchContentChangeEventsResult> {
  const now = input?.now ?? new Date();
  const rows = await claimContentChangeEvents(input?.limit ?? 200, now, input?.organizationId);
  const result: DispatchContentChangeEventsResult = {
    claimed: rows.length,
    dispatched: 0,
    failed: 0,
    abandoned: 0,
    webhookDeliveries: 0,
    progressEvents: 0,
  };
  const dispatched: ContentChangeEventRecord[] = [];

  for (const row of rows) {
    const event = toContentChangeEventRecord(row);
    try {
      result.webhookDeliveries += await (input?.enqueueWebhooks ?? enqueueWebhookDeliveries)(
        toOutboundWebhookEvent(event),
      );
      await markDispatched(event.id, now);
      result.dispatched += 1;
      dispatched.push(event);
    } catch (error) {
      if (row.claimAttempts >= CONTENT_CHANGE_EVENT_MAX_CLAIMS) {
        await markDispatched(event.id, now, true);
        result.abandoned += 1;
        logger.error(
          { contentChangeEventId: event.id, claimAttempts: row.claimAttempts },
          "content change event abandoned after repeated dispatch failures",
        );
        continue;
      }
      result.failed += 1;
      logger.warn(
        {
          contentChangeEventId: event.id,
          claimAttempts: row.claimAttempts,
          error: error instanceof Error ? error.name : "unknown",
        },
        "content change event dispatch failed; will retry",
      );
    }
  }

  // Best effort: a failed check is tried again with the scope's next change.
  const progressInputs = dispatched.filter((event) => isContentProgressInputEventType(event.type));
  if (progressInputs.length > 0) {
    const scopes = contentProgressScopesFor(
      progressInputs,
      await projectsWatchingProgress(progressInputs),
    );
    for (const scope of scopes.slice(0, MAX_PROGRESS_CHECKS_PER_TICK)) {
      try {
        const events = await (input?.checkProgress ?? checkContentProgress)(scope, now);
        result.progressEvents += events.length;
      } catch (error) {
        logger.warn(
          {
            projectId: scope.projectId,
            fileId: scope.fileId,
            error: error instanceof Error ? error.name : "unknown",
          },
          "content progress check failed",
        );
      }
    }
    if (scopes.length > MAX_PROGRESS_CHECKS_PER_TICK) {
      logger.warn(
        { scopes: scopes.length, checked: MAX_PROGRESS_CHECKS_PER_TICK },
        "content progress checks capped for this tick",
      );
    }
  }

  return result;
}

/** Deletes dispatched content events past the retention window, a batch a tick. */
export async function pruneContentChangeEvents(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - CONTENT_CHANGE_EVENT_RETENTION_MS);
  const old = db
    .select({ id: schema.contentChangeEvents.id })
    .from(schema.contentChangeEvents)
    .where(
      and(
        isNotNull(schema.contentChangeEvents.dispatchedAt),
        lt(schema.contentChangeEvents.occurredAt, cutoff),
      ),
    )
    .limit(PRUNE_BATCH_SIZE);
  const deleted = await db
    .delete(schema.contentChangeEvents)
    .where(inArray(schema.contentChangeEvents.id, old))
    .returning({ id: schema.contentChangeEvents.id });
  return deleted.length;
}
