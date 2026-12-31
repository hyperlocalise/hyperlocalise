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
import { sql } from "drizzle-orm";

import { db, type DatabaseClient } from "@/lib/database/client";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

import { insertNotifications } from "./insert-notifications";
import { excerptOf } from "./run-failure-notifications";
import { listOperatorsByOrganization } from "./workspace-operators";

/** How far back a sweep looks, so one that failed or was skipped is made up for by the next. */
const LOOKBACK_MS = 24 * 60 * 60 * 1000;

type StoppedConnection = Pick<
  Parameters<typeof insertNotifications>[1][number],
  | "organizationId"
  | "projectId"
  | "webhookEndpointId"
  | "contentSyncId"
  | "type"
  | "dedupeKey"
  | "payload"
>;

/** A name for the endpoint. The rest of its address can hold a secret, so only the host is used. */
function webhookName(description: string | null, url: string): string {
  return description?.trim() || (URL.canParse(url) ? new URL(url).host : "Webhook");
}

/** Endpoints that were switched off for failing. One a person switched off tells nobody. */
async function listStoppedWebhooks(
  database: DatabaseClient,
  since: Date,
): Promise<StoppedConnection[]> {
  const { rows } = await database.execute<{
    id: string;
    organization_id: string;
    description: string | null;
    url: string;
    disabled_at: string | Date;
  }>(sql`
    select id, organization_id, description, url, disabled_at from webhook_endpoints
    where disabled_reason = 'too_many_failures' and disabled_at > ${since.toISOString()}::timestamptz`);
  return rows.map((row) => ({
    organizationId: row.organization_id,
    webhookEndpointId: row.id,
    type: "webhook_stopped",
    dedupeKey: `webhook_stopped:${row.id}:${new Date(row.disabled_at).getTime()}`,
    payload: { issueTitle: webhookName(row.description, row.url) },
  }));
}

/**
 * Content syncs whose last finished run failed. A run someone started by hand does not notify,
 * because they see how it ends, but it counts as a success when it works. The run that worked last
 * tells one series of failures from the next, so each series notifies once.
 */
async function listFailedContentSyncs(
  database: DatabaseClient,
  since: Date,
): Promise<StoppedConnection[]> {
  const { rows } = await database.execute<{
    sync_id: string;
    run_id: string;
    organization_id: string;
    project_id: string;
    project_name: string;
    provider: string | null;
    error_code: string | null;
    error_message: string | null;
    last_success_id: string | null;
  }>(sql`
    select distinct on (r.sync_id) r.sync_id, r.id as run_id, r.organization_id, r.project_id,
      p.name as project_name, s.sync_config ->> 'provider' as provider, r.error_code,
      r.error_message, ok.id as last_success_id
    from project_content_sync_runs r
    join project_content_syncs s on s.id = r.sync_id
    join projects p on p.id = r.project_id and (p.source <> 'native' or p.is_active)
    left join lateral (
      select done.id, done.created_at from project_content_sync_runs done
      where done.sync_id = r.sync_id and done.status = 'succeeded'
      order by done.created_at desc limit 1
    ) ok on true
    where r.status = 'failed' and r.trigger <> 'manual'
      and r.started_at > ${since.toISOString()}::timestamptz
      and (ok.id is null or ok.created_at < r.created_at)
    order by r.sync_id, r.created_at desc`);
  return rows.map((row) => ({
    organizationId: row.organization_id,
    projectId: row.project_id,
    contentSyncId: row.sync_id,
    type: "content_sync_failed",
    dedupeKey: `content_sync_failed:${row.sync_id}:${row.last_success_id ?? "never"}`,
    payload: {
      issueTitle: row.project_name,
      contentSyncId: row.sync_id,
      runId: row.run_id,
      ...(row.provider ? { syncProvider: row.provider } : {}),
      errorCode: row.error_code,
      ...(row.error_message ? { errorMessage: excerptOf(row.error_message) } : {}),
    },
  }));
}

/** An endpoint that is on again, and a sync that works again, ask nobody to look at them. */
async function markRecoveredRead(database: DatabaseClient, now: Date): Promise<void> {
  await database.execute(sql`
    update issue_notifications n set read_at = ${now.toISOString()}::timestamptz
    where n.read_at is null and (
      (n.type = 'webhook_stopped' and exists (
        select 1 from webhook_endpoints e
        where e.id = n.webhook_endpoint_id
          and (e.disabled_at is null or e.disabled_reason is distinct from 'too_many_failures')
      ))
      or (n.type = 'content_sync_failed' and exists (
        select 1 from project_content_sync_runs ok
        where ok.sync_id = n.content_sync_id and ok.status = 'succeeded'
          and ok.created_at > coalesce((
            select failed.created_at from project_content_sync_runs failed
            where failed.id = (n.payload ->> 'runId')::uuid
          ), n.created_at)
      ))
    )`);
}

/** Tells the admins once when a webhook is switched off for failing or a content sync fails. */
export async function runStoppedConnectionSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
}): Promise<{ stopped: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;
  const since = new Date(now.getTime() - LOOKBACK_MS);
  await markRecoveredRead(database, now);

  const stopped = [
    ...(await listStoppedWebhooks(database, since)),
    ...(await listFailedContentSyncs(database, since)),
  ];
  if (stopped.length === 0) return { stopped: 0, notified: 0 };

  const operators = await listOperatorsByOrganization(database, [
    ...new Set(stopped.map(({ organizationId }) => organizationId)),
  ]);
  const notificationIds = await insertNotifications(
    database,
    stopped.flatMap((connection) =>
      (operators.get(connection.organizationId) ?? [])
        .filter(({ role }) => role === "admin")
        .map(({ userId }) => ({ ...connection, recipientUserId: userId, createdAt: now })),
    ),
  );
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { stopped: stopped.length, notified: notificationIds.length };
}
