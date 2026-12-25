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
import { listOperatorsByOrganization, type Operators } from "./workspace-operators";

const DAY_MS = 24 * 60 * 60 * 1000;
/** A project takes longer to bring back on track than a task, so its reminder comes sooner. */
export const PROJECT_DUE_SOON_WINDOW_MS = 3 * DAY_MS;
/** Projects later than this are left alone; nobody needs a first reminder that late. */
const PROJECT_OVERDUE_LOOKBACK_MS = 7 * DAY_MS;

/** Jobs that keep a project (`p`) from being done. The project list counts the same ones. */
const openJobsSql = sql`(
  select count(*)::int from jobs j
  where j.organization_id = p.organization_id and j.project_id = p.id
    and j.status in ('queued', 'running', 'waiting_for_review')
)`;

/** An archived project (`p`) asks for nothing. */
const isActiveSql = sql`(p.source <> 'native' or p.is_active)`;

/** Reads the reminders of projects that are done, archived or due at another time now. */
async function markSettledRead(database: DatabaseClient, now: Date): Promise<void> {
  await database.execute(sql`
    update issue_notifications n set read_at = ${now.toISOString()}::timestamptz
    from projects p
    where p.id = n.project_id and n.type in ('project_due_soon', 'project_overdue')
      and n.read_at is null
      and not (
        ${isActiveSql}
        and p.due_at is not null
        and date_trunc('milliseconds', p.due_at) = (n.payload ->> 'dueAt')::timestamptz
        and (n.type = 'project_overdue') = (p.due_at < ${now.toISOString()}::timestamptz)
        and ${openJobsSql} > 0
      )`);
}

/** The localization managers, or the admins of a workspace that has none. */
function recipientsOf(operators: Operators): string[] {
  const managers = operators.filter(({ role }) => role === "localization_manager");
  const recipients = managers.length > 0 ? managers : operators.filter((o) => o.role === "admin");
  return recipients.map(({ userId }) => userId);
}

/**
 * Reminds the people who run a workspace's projects of one with open jobs: when it is due soon, and
 * once it is late. Each tells once per due date, so it is safe to run often.
 */
export async function runProjectDueSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
}): Promise<{ considered: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;
  await markSettledRead(database, now);

  const { rows: projects } = await database.execute<{
    id: string;
    organization_id: string;
    name: string;
    due_at: string | Date;
    open_jobs: number;
  }>(sql`
    select * from (
      select p.id, p.organization_id, p.name, p.due_at, ${openJobsSql} as open_jobs
      from projects p
      where ${isActiveSql}
        and p.due_at <= ${new Date(now.getTime() + PROJECT_DUE_SOON_WINDOW_MS).toISOString()}::timestamptz
        and p.due_at >= ${new Date(now.getTime() - PROJECT_OVERDUE_LOOKBACK_MS).toISOString()}::timestamptz
    ) due where open_jobs > 0`);
  if (projects.length === 0) return { considered: 0, notified: 0 };

  const operators = await listOperatorsByOrganization(database, [
    ...new Set(projects.map((project) => project.organization_id)),
  ]);
  const notificationIds = await insertNotifications(
    database,
    projects.flatMap((project) => {
      const dueAt = new Date(project.due_at);
      const type = dueAt < now ? ("project_overdue" as const) : ("project_due_soon" as const);
      return recipientsOf(operators.get(project.organization_id) ?? []).map((recipientUserId) => ({
        organizationId: project.organization_id,
        projectId: project.id,
        recipientUserId,
        type,
        dedupeKey: `${type}:${project.id}:${dueAt.getTime()}`,
        payload: {
          issueTitle: project.name,
          dueAt: dueAt.toISOString(),
          openJobCount: project.open_jobs,
        },
        createdAt: now,
      }));
    }),
  );
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { considered: projects.length, notified: notificationIds.length };
}
