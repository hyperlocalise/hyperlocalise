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
import { and, eq, exists, inArray, isNotNull, ne, sql, type SQL } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { organizationMembershipRoleEnum } from "@/lib/database/schema/enums";
import { excludeReplacingWorkosMembershipSql } from "@/lib/workos/constants";

import { openFileTaskWhere } from "./open-file-task";

/**
 * Tasks given to a vendor team. An open translate task, or an open or waiting post-edit or
 * proofread task, on a file can be given to a vendor team instead of a person: the team is then
 * the task's audience, first to claim it (`task-audience.ts`), so anyone in the team who works on jobs can claim it. The team's
 * managers (team role Manager) also see every such task of the team, its page included, and hand
 * each one to a person in the team or back to the team. They work on it only once they own it.
 *
 * The Go service keeps the same rule in `managedTeamTaskSQL` in apps/go-svc/vendor-access.go.
 * Keep them in step.
 */
export function managedTeamTaskWhere(input: { organizationId: string; userId: string }): SQL {
  return and(
    eq(schema.jobs.organizationId, input.organizationId),
    sql`exists (${managedTeamEntriesSql(input)})`,
    openFileTaskWhere({ organizationId: input.organizationId, includeWaiting: true }),
  )!;
}

/** The task's audience entries (outer `jobs`) for a vendor team the person manages. */
function managedTeamEntriesSql(input: { organizationId: string; userId: string }): SQL {
  return sql`select mte.team_id from ${schema.jobAudienceEntries} mte
    join ${schema.teamMemberships} mtm on mtm.team_id = mte.team_id
    join ${schema.teams} mt on mt.id = mte.team_id
    where mte.job_id = "jobs"."id"
      and mtm.user_id = ${input.userId} and mtm.role = 'manager'
      and mt.is_vendor and mt.organization_id = ${input.organizationId}`;
}

/** The task with this id when it was given to a vendor team the person manages, or null. */
export async function findManagedTeamTask(input: {
  organizationId: string;
  userId: string;
  jobId: string;
  database?: DatabaseClient;
}): Promise<{ jobId: string; projectId: string } | null> {
  const [job] = await (input.database ?? db)
    .select({ id: schema.jobs.id, projectId: schema.jobs.projectId })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, input.jobId), managedTeamTaskWhere(input)))
    .limit(1);
  return job?.projectId ? { jobId: job.id, projectId: job.projectId } : null;
}

/** Roles that work on jobs: the Member role only reads. */
const JOB_WORKER_ROLES = organizationMembershipRoleEnum.enumValues.filter((role) =>
  hasCapability(role, "jobs:write"),
);

/**
 * Whether a task can be given to the team: a vendor team of the workspace with a manager who is an
 * active member whose role works on jobs. A team with none would hold the task where no one sees
 * it. Keep in step with `assignableVendorTeamSQL` in apps/go-svc/project-jobs.go.
 */
export async function isAssignableVendorTeam(input: {
  organizationId: string;
  teamId: string;
  database?: DatabaseClient;
}): Promise<boolean> {
  const database = input.database ?? db;
  const [team] = await database
    .select({ id: schema.teams.id })
    .from(schema.teams)
    .where(
      and(
        eq(schema.teams.id, input.teamId),
        eq(schema.teams.organizationId, input.organizationId),
        eq(schema.teams.isVendor, true),
        exists(
          database
            .select({ id: schema.teamMemberships.id })
            .from(schema.teamMemberships)
            .innerJoin(
              schema.organizationMemberships,
              and(
                eq(schema.organizationMemberships.userId, schema.teamMemberships.userId),
                eq(schema.organizationMemberships.organizationId, input.organizationId),
              ),
            )
            .where(
              and(
                eq(schema.teamMemberships.teamId, schema.teams.id),
                eq(schema.teamMemberships.role, "manager"),
                inArray(schema.organizationMemberships.role, JOB_WORKER_ROLES),
                // An active member: invited and accepted, not being replaced.
                isNotNull(schema.organizationMemberships.workosMembershipId),
                ne(schema.organizationMemberships.workosMembershipId, ""),
                excludeReplacingWorkosMembershipSql(
                  schema.organizationMemberships.workosMembershipId,
                ),
              ),
            ),
        ),
      ),
    )
    .limit(1);
  return Boolean(team);
}
