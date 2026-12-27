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
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

import { insertNotifications } from "./insert-notifications";
import { listOperatorsByOrganization, type Operators } from "./workspace-operators";

const logger = createLogger("run-failure-notifications");

/** How far back a sweep looks, so one that failed or was skipped is made up for by the next. */
const LOOKBACK_MS = 24 * 60 * 60 * 1000;
const MAX_ERROR_LENGTH = 300;

type Kind = "automation" | "workflow";

/** The newest failed run of a workflow or automation that has not run well since. */
type FailedRun = {
  kind: Kind;
  subjectId: string;
  runId: string;
  organizationId: string;
  name: string;
  authorUserId: string | null;
  error: string | null;
};

/**
 * What the two kinds of run have in common. `counts` leaves out runs that say nothing about how the
 * live workflow does: test runs, and runs inside another workflow, which reports the failure itself.
 */
const SOURCES: Record<Kind, { runs: string; subjects: string; subjectId: string; counts: string }> =
  {
    automation: {
      runs: "workspace_automation_runs",
      subjects: "workspace_automations",
      subjectId: "automation_id",
      counts: "true",
    },
    workflow: {
      runs: "visual_workflow_runs",
      subjects: "visual_workflows",
      subjectId: "visual_workflow_id",
      counts: "r.mode = 'live' and r.parent_run_id is null",
    },
  };

/**
 * Workflows or automations whose last finished run failed. A run someone started by hand does not
 * notify, because they see how it ends, but it counts as a success when it works.
 */
async function listFailedRuns(
  database: DatabaseClient,
  kind: Kind,
  since: Date,
): Promise<FailedRun[]> {
  const source = SOURCES[kind];
  const runs = sql.raw(source.runs);
  const subjectId = sql.raw(source.subjectId);
  const failed: SQL =
    kind === "workflow" ? sql`r.status in ('failed', 'needs_attention')` : sql`r.status = 'failed'`;
  const { rows } = await database.execute<{
    subject_id: string;
    run_id: string;
    organization_id: string;
    name: string;
    author_user_id: string | null;
    error: string | null;
  }>(sql`
    select distinct on (r.${subjectId}) r.${subjectId} as subject_id, r.id as run_id,
      r.organization_id, s.name, s.author_user_id, r.error ->> 'message' as error
    from ${runs} r
    join ${sql.raw(source.subjects)} s on s.id = r.${subjectId} and s.status <> 'archived'
    where ${failed} and r.trigger_source <> 'manual' and ${sql.raw(source.counts)}
      and r.updated_at > ${since.toISOString()}::timestamptz
      and not exists (${laterSuccess(kind, sql`r.${subjectId}`, sql`r.created_at`)})
    order by r.${subjectId}, r.created_at desc, r.id desc`);
  return rows.map((row) => ({
    kind,
    subjectId: row.subject_id,
    runId: row.run_id,
    organizationId: row.organization_id,
    name: row.name,
    authorUserId: row.author_user_id,
    error: row.error,
  }));
}

/** A run of the workflow or automation that worked and started, or was tried again, after a moment. */
function laterSuccess(kind: Kind, subject: SQL, after: SQL): SQL {
  const source = SOURCES[kind];
  return sql`
    select 1 from ${sql.raw(source.runs)} ok
    where ok.${sql.raw(source.subjectId)} = ${subject} and ok.status = 'succeeded'
      and ${sql.raw(source.counts.replaceAll("r.", "ok."))}
      and ok.created_at > ${after}`;
}

/** The maker, or the workspace's admins once the maker can no longer open the workflow. */
function recipientsOf(run: FailedRun, operators: Operators): string[] {
  if (run.authorUserId && operators.some(({ userId }) => userId === run.authorUserId)) {
    return [run.authorUserId];
  }
  return operators.filter(({ role }) => role === "admin").map(({ userId }) => userId);
}

function subjectColumn(kind: Kind) {
  return kind === "automation"
    ? schema.issueNotifications.automationId
    : schema.issueNotifications.visualWorkflowId;
}

/**
 * Adds the notifications of one workspace's failed runs of one kind, except for people who were
 * already told since the workflow last worked.
 */
async function notifyFailedRuns(
  database: DatabaseClient,
  kind: Kind,
  runs: FailedRun[],
  operators: Operators,
  now: Date,
): Promise<string[]> {
  const wanted = runs.flatMap((run) =>
    recipientsOf(run, operators).map((recipientUserId) => ({ run, recipientUserId })),
  );
  if (wanted.length === 0) return [];

  const notifications = schema.issueNotifications;
  const column = subjectColumn(kind);
  const told = await database
    .select({ recipientUserId: notifications.recipientUserId, subjectId: column })
    .from(notifications)
    .where(
      and(
        eq(notifications.type, "run_failed"),
        inArray(
          column,
          runs.map(({ subjectId }) => subjectId),
        ),
        sql`not exists (${laterSuccess(kind, sql`${column}`, runStartedAt(kind))})`,
      ),
    );
  const toldKeys = new Set(
    told.map(({ recipientUserId, subjectId }) => `${subjectId}:${recipientUserId}`),
  );

  return insertNotifications(
    database,
    wanted
      .filter(({ run, recipientUserId }) => !toldKeys.has(`${run.subjectId}:${recipientUserId}`))
      .map(({ run, recipientUserId }) => {
        const subject =
          kind === "automation"
            ? { automationId: run.subjectId }
            : { visualWorkflowId: run.subjectId };
        return {
          organizationId: run.organizationId,
          recipientUserId,
          ...subject,
          type: "run_failed" as const,
          dedupeKey: `run_failed:${run.runId}`,
          payload: {
            issueTitle: run.name,
            ...subject,
            runId: run.runId,
            ...(run.error ? { errorMessage: excerptOf(run.error) } : {}),
          },
          createdAt: now,
        };
      }),
  );
}

/** The start of the message. Postgres refuses an emoji cut in half, so what is left of it goes. */
export function excerptOf(error: string): string {
  return error.slice(0, MAX_ERROR_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
}

/** When the run a notification is about started, or when it was sent if the run is gone. */
function runStartedAt(kind: Kind): SQL {
  const { payload, createdAt } = schema.issueNotifications;
  return sql`coalesce((
    select told.created_at from ${sql.raw(SOURCES[kind].runs)} told
    where told.id = (${payload} ->> 'runId')::uuid
  ), ${createdAt})`;
}

/** A workflow that works again asks nobody to look at it. */
async function markRecoveredRead(database: DatabaseClient, kind: Kind, now: Date): Promise<void> {
  const notifications = schema.issueNotifications;
  const column = subjectColumn(kind);
  await database
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.type, "run_failed"),
        isNull(notifications.readAt),
        sql`${column} is not null`,
        sql`exists (${laterSuccess(kind, sql`${column}`, runStartedAt(kind))})`,
      ),
    );
}

/**
 * Tells the maker of a workflow or automation that its runs fail: once, until a run works again.
 * Runs end in many places, in the web app and in go-svc, so this looks at the runs themselves.
 */
export async function runFailedRunSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
}): Promise<{ failing: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;
  const since = new Date(now.getTime() - LOOKBACK_MS);
  const notificationIds: string[] = [];
  let failing = 0;

  for (const kind of ["automation", "workflow"] as const) {
    await markRecoveredRead(database, kind, now);
    const failedRuns = await listFailedRuns(database, kind, since);
    if (failedRuns.length === 0) continue;
    failing += failedRuns.length;
    const byOrganization = Map.groupBy(failedRuns, ({ organizationId }) => organizationId);
    const operators = await listOperatorsByOrganization(database, [...byOrganization.keys()]);
    for (const [organizationId, runs] of byOrganization) {
      try {
        const people = operators.get(organizationId) ?? [];
        notificationIds.push(...(await notifyFailedRuns(database, kind, runs, people, now)));
      } catch (error) {
        logger.warn(
          { organizationId, kind, error: error instanceof Error ? error.name : "unknown" },
          "failed run notifications failed",
        );
      }
    }
  }

  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { failing, notified: notificationIds.length };
}
