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
import { and, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { organizationMembershipRoleEnum } from "@/lib/database/schema/enums";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  REPLACING_WORKOS_MEMBERSHIP_ID,
  REPLACING_WORKOS_MEMBERSHIP_ID_PREFIX,
} from "@/lib/workos/constants";

import { excludedAsEarlierOwnerSql } from "./different-reviewer";
import { openFileTaskWhere } from "./open-file-task";

/**
 * Tasks for several people and teams (docs/adr/2026-12-05-task-audiences-design.md).
 *
 * A task for people (translate, post-edit or proofread) can be given to an audience instead of
 * one person: any mix of people and teams, each optionally narrowed to some workspace roles
 * (`job_audience_entries`). With `jobs.assignment_mode = 'claim'` anyone eligible may claim it
 * while it has no owner: the first to claim it owns it, and from then on it is an ordinary owned
 * task. The owner may release it back to the audience. With `auto`, the platform picks one
 * eligible person when the task opens (`auto-assign-task.ts`).
 *
 * Who is eligible follows who may be named owner today (`job-owner.ts`): the owner of a task on a
 * file (translate, post-edit or proofread) reaches it through the task whatever team its project
 * is in, so the audience is the grant; the owner of a task on chosen strings works through the
 * project, so they must be able to open it.
 *
 * The Go service keeps the same rule in `eligibleTaskOwnerSQL` in apps/go-svc/task-audience.go.
 * Keep them in step.
 */

export type TaskAudienceRole = (typeof organizationMembershipRoleEnum.enumValues)[number];

export type TaskAudienceEntryInput =
  | { kind: "user"; userId: string; roles?: TaskAudienceRole[] | null }
  | { kind: "team"; teamId: string; roles?: TaskAudienceRole[] | null };

/** Roles that work on jobs: the Member role only reads. */
const JOB_WORKER_ROLES = organizationMembershipRoleEnum.enumValues.filter((role) =>
  hasCapability(role, "jobs:write"),
);

function roleArray(roles: readonly string[]): SQL {
  return sql`array[${sql.join(
    roles.map((role) => sql`${role}`),
    sql`, `,
  )}]::organization_membership_role[]`;
}

/** Roles that see every project of the workspace (`teams:write`), so may hold a translate task anywhere. */
const ALL_PROJECT_ROLES = organizationMembershipRoleEnum.enumValues.filter((role) =>
  hasCapability(role, "teams:write"),
);

/** A translate task for a person (the outer row `job`). */
function translateTaskSql(job: SQL): SQL {
  return sql`(${job}.kind = 'translation'
    and coalesce(${job}.input_payload -> 'metadata' ->> 'workflowTaskStep', '') = 'translate')`;
}

/**
 * A translate task that names no file (the outer row `job`): its owner cannot reach it through
 * the task (`task-access.ts`) and works through project access. A translate task on a file is
 * reached through the task, as a post-edit or proofread task is.
 */
function translateTaskWithoutFileSql(job: SQL): SQL {
  return sql`(${translateTaskSql(job)} and coalesce(${job}.input_payload ->> 'sourceFileId', '') = '')`;
}

/**
 * A task on chosen strings, of several files perhaps (the outer row `job`): it names no file, so
 * its owner cannot reach it through the task (`task-access.ts`) and works through project access,
 * as for a translate task.
 */
function stringsTaskSql(job: SQL): SQL {
  return sql`(coalesce(${job}.input_payload ->> 'sourceFileId', '') = '' and exists (
    select 1 from translation_job_details tsd where tsd.job_id = ${job}.id and tsd.type = 'keys'))`;
}

/**
 * The rule for who may own a task with an audience, as conditions on `tae` (an audience entry of
 * the task), `tam` (the person's workspace membership), the person `user` and the task `job`:
 *
 * - in the audience, directly or through a team they are in now, with a role the entry allows;
 * - an active member whose role works on jobs;
 * - not left out of the task, and not the owner of an earlier task when the task asks for a
 *   different reviewer (`different-reviewer.ts`);
 * - able to work in every language of the task (`coversTaskLocalesSql`);
 * - for a task on chosen strings (or a translate task with no file), someone who can work in its
 *   project (a role that sees every project, the project's team, or a project access grant that
 *   lets them edit) and not a vendor: such a task is worked on through the project. The owner of
 *   a translate, post-edit or proofread task on a file reaches it through the task itself
 *   (`task-access.ts`), as a named owner does.
 */
function eligibilitySql(input: { job: SQL; user: SQL }): SQL {
  const { job, user } = input;
  return sql`tae.job_id = ${job}.id
    and tam.organization_id = ${job}.organization_id and tam.user_id = ${user}
    and (tae.user_id = ${user} or exists (
      select 1 from team_memberships tatm where tatm.team_id = tae.team_id and tatm.user_id = ${user}
    ))
    and (tae.roles is null or tam.role = any(tae.roles))
    and tam.role = any(${roleArray(JOB_WORKER_ROLES)})
    and coalesce(tam.workos_membership_id, '') <> ''
    and tam.workos_membership_id <> ${REPLACING_WORKOS_MEMBERSHIP_ID}
    and tam.workos_membership_id not like ${`${REPLACING_WORKOS_MEMBERSHIP_ID_PREFIX}%`}
    and not (${user} = any(${job}.excluded_user_ids))
    and not ${excludedAsEarlierOwnerSql({ job, user })}
    and ${coversTaskLocalesSql({ job, user, role: sql`tam.role` })}
    and (not (${translateTaskWithoutFileSql(job)} or ${stringsTaskSql(job)}) or (
      not exists (
        select 1 from team_memberships tvm join teams tvt on tvt.id = tvm.team_id
        where tvm.user_id = ${user} and tvt.organization_id = ${job}.organization_id and tvt.is_vendor
      )
      and ${worksInProjectSql({ project: sql`${job}.project_id`, user, role: sql`tam.role` })}
    ))`;
}

/**
 * Whether the person (with workspace role `role`) may work in every target language of the task
 * (the outer row `job`, `input_payload.targetLocales`): they see the whole project (a role that
 * sees every project, or the project's team), no project access grant names them, or one of their
 * grants covers every language, by an empty list or by naming each. Languages compare
 * case-insensitively, with `_` as `-`. Someone shared a project only for French is not given its
 * German task. The Go service keeps the same rule in `CoversTaskLocalesSQLFor`
 * (internal/taskaudience/taskaudience.go).
 */
export function coversTaskLocalesSql(input: { job: SQL; user: SQL; role: SQL }): SQL {
  const { job, user, role } = input;
  const grantOf = sql`tlg.project_id = ${job}.project_id and (tlg.user_id = ${user} or exists (
    select 1 from team_memberships tlgm where tlgm.team_id = tlg.team_id and tlgm.user_id = ${user}
  ))`;
  return sql`(${role} = any(${roleArray(ALL_PROJECT_ROLES)}) or exists (
    select 1 from projects tlp join team_memberships tlpm on tlpm.team_id = tlp.team_id
    where tlp.id = ${job}.project_id and tlpm.user_id = ${user}
  ) or not exists (
    select 1 from project_access_grants tlg where ${grantOf}
  ) or exists (
    select 1 from project_access_grants tlg
    where ${grantOf}
      and (cardinality(tlg.locales) = 0 or not exists (
        select 1 from jsonb_array_elements_text(case
          when jsonb_typeof(${job}.input_payload -> 'targetLocales') = 'array'
          then ${job}.input_payload -> 'targetLocales' else '[]'::jsonb end) tlt(locale)
        where not exists (
          select 1 from unnest(tlg.locales) tll(locale)
          where lower(replace(tll.locale, '_', '-')) = lower(replace(tlt.locale, '_', '-'))
        )
      ))
  ))`;
}

/**
 * Whether a workspace member may work in every one of these languages of the project
 * (`coversTaskLocalesSql`), for someone named on a task rather than picked from an audience. True
 * when they are not a member, so the caller's own member check gives the error.
 */
export async function memberCoversTaskLocales(input: {
  organizationId: string;
  projectId: string;
  userId: string;
  locales: readonly string[];
  database?: DatabaseClient;
}): Promise<boolean> {
  const payload = JSON.stringify({ targetLocales: input.locales });
  const rows = await (input.database ?? db).execute<{ ok: boolean }>(sql`
    select ${coversTaskLocalesSql({ job: sql`j`, user: sql`m.user_id`, role: sql`m.role` })} as ok
    from organization_memberships m,
      (select ${input.projectId}::text as project_id, ${payload}::jsonb as input_payload) j
    where m.organization_id = ${input.organizationId} and m.user_id = ${input.userId}
    limit 1`);
  return rows.rows[0]?.ok ?? true;
}

/**
 * Whether the person (with workspace role `role`) can work in the project: a role that sees every
 * project, the project's team, or a project access grant that lets them edit.
 */
function worksInProjectSql(input: { project: SQL; user: SQL; role: SQL }): SQL {
  const { project, user, role } = input;
  return sql`(${role} = any(${roleArray(ALL_PROJECT_ROLES)}) or exists (
    select 1 from projects tap join team_memberships tapm on tapm.team_id = tap.team_id
    where tap.id = ${project} and tapm.user_id = ${user}
  ) or exists (
    select 1 from project_access_grants tag
    where tag.project_id = ${project} and tag.role <> 'viewer'
      and (tag.user_id = ${user} or exists (
        select 1 from team_memberships tagm where tagm.team_id = tag.team_id and tagm.user_id = ${user}
      ))
  ))`;
}

/**
 * Whether a workspace member can work in the project, as the owner of a task worked on through
 * the project (a translate task, a task on chosen strings) must.
 */
export async function canWorkInProject(input: {
  organizationId: string;
  projectId: string;
  userId: string;
}): Promise<boolean> {
  const rows = await db.execute<{ ok: boolean }>(sql`
    select ${worksInProjectSql({
      project: sql`${input.projectId}`,
      user: sql`m.user_id`,
      role: sql`m.role`,
    })} as ok
    from organization_memberships m
    where m.organization_id = ${input.organizationId} and m.user_id = ${input.userId}
    limit 1`);
  return Boolean(rows.rows[0]?.ok);
}

/** Whether the person may own the task (the outer `jobs` row). See `eligibilitySql`. */
export function eligibleTaskOwnerWhere(input: { userId: string }): SQL {
  return sql`exists (
    select 1 from job_audience_entries tae, organization_memberships tam
    where ${eligibilitySql({ job: sql`"jobs"`, user: sql`${input.userId}::uuid` })}
  )`;
}

/**
 * A task for people that can have an audience: a post-edit or proofread task on a file or on
 * chosen strings, open or waiting, or an open translate task. Neither belongs to an agent or a provider.
 */
export function audienceTaskWhere(input: { organizationId: string }): SQL {
  return or(
    openFileTaskWhere({ organizationId: input.organizationId, includeWaiting: true }),
    and(
      eq(schema.jobs.organizationId, input.organizationId),
      eq(schema.jobs.status, "waiting_for_review"),
      or(isNull(schema.jobs.assigneeType), ne(schema.jobs.assigneeType, "agent")),
      translateTaskSql(sql`"jobs"`),
      sql`not exists (select 1 from external_job_details tx where tx.job_id = "jobs"."id")`,
    ),
    // A post-edit or proofread task on chosen strings, open or waiting.
    and(
      eq(schema.jobs.organizationId, input.organizationId),
      eq(schema.jobs.kind, "proofread"),
      or(
        eq(schema.jobs.status, "waiting_for_review"),
        and(eq(schema.jobs.status, "queued"), isNotNull(schema.jobs.afterJobId)),
      ),
      or(isNull(schema.jobs.assigneeType), ne(schema.jobs.assigneeType, "agent")),
      stringsTaskSql(sql`"jobs"`),
      sql`not exists (select 1 from external_job_details tx where tx.job_id = "jobs"."id")`,
    ),
  )!;
}

/** An open or waiting task with an audience that nobody owns yet. */
export function unclaimedTaskWhere(input: { organizationId: string }): SQL {
  return and(
    audienceTaskWhere(input),
    eq(schema.jobs.assignmentMode, "claim"),
    isNull(schema.jobs.ownerUserId),
  )!;
}

/** Unclaimed tasks the person may claim: what their Available list shows. */
export function availableTaskWhere(input: { organizationId: string; userId: string }): SQL {
  return and(unclaimedTaskWhere(input), eligibleTaskOwnerWhere(input))!;
}

/**
 * The people who may own the task now: for the `job_available` notice and for auto-assignment.
 * Same rule as `eligibleTaskOwnerWhere`, listed from the audience side.
 */
export async function listEligibleTaskOwnerIds(input: {
  organizationId: string;
  jobId: string;
  database?: DatabaseClient;
}): Promise<string[]> {
  const rows = await (input.database ?? db).execute<{ user_id: string }>(sql`
    select distinct tam.user_id
    from jobs j, job_audience_entries tae, organization_memberships tam
    where j.id = ${input.jobId} and j.organization_id = ${input.organizationId}
      and ${eligibilitySql({ job: sql`j`, user: sql`tam.user_id` })}
    order by tam.user_id
  `);
  return rows.rows.map((row) => row.user_id);
}

/**
 * The people who may own the task, in the audience's order: by the first entry that names them,
 * then by id within a team. "First" auto-assignment takes the head of this list.
 */
export async function listEligibleTaskOwnersInOrder(input: {
  organizationId: string;
  jobId: string;
  database?: DatabaseClient;
}): Promise<string[]> {
  const rows = await (input.database ?? db).execute<{ user_id: string }>(sql`
    select tam.user_id
    from jobs j, job_audience_entries tae, organization_memberships tam
    where j.id = ${input.jobId} and j.organization_id = ${input.organizationId}
      and ${eligibilitySql({ job: sql`j`, user: sql`tam.user_id` })}
    group by tam.user_id
    order by min(tae.position), tam.user_id
  `);
  return rows.rows.map((row) => row.user_id);
}

export type TaskAudienceEntryError = {
  code: "invalid_task_audience";
  message: string;
};

/**
 * Checks an audience against the workspace: every person a member, every team one of its
 * teams. Returns the entries without duplicates.
 */
export async function validateTaskAudience(input: {
  organizationId: string;
  entries: TaskAudienceEntryInput[];
  database?: DatabaseClient;
}): Promise<Result<TaskAudienceEntryInput[], TaskAudienceEntryError>> {
  const database = input.database ?? db;
  const byKey = new Map<string, TaskAudienceEntryInput>();
  for (const entry of input.entries) {
    const key = entry.kind === "user" ? `user:${entry.userId}` : `team:${entry.teamId}`;
    const roles = entry.roles && entry.roles.length > 0 ? [...new Set(entry.roles)] : null;
    byKey.set(key, { ...entry, roles });
  }
  const entries = [...byKey.values()];
  if (entries.length === 0) {
    return err({ code: "invalid_task_audience", message: "Add at least one person or team" });
  }

  const userIds = entries.flatMap((entry) => (entry.kind === "user" ? [entry.userId] : []));
  const teamIds = entries.flatMap((entry) => (entry.kind === "team" ? [entry.teamId] : []));
  if (userIds.length > 0) {
    const members = await database
      .select({ userId: schema.organizationMemberships.userId })
      .from(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.organizationId, input.organizationId),
          inArray(schema.organizationMemberships.userId, userIds),
        ),
      );
    if (members.length !== new Set(userIds).size) {
      return err({
        code: "invalid_task_audience",
        message: "Every person must be a member of the workspace",
      });
    }
  }
  if (teamIds.length > 0) {
    const teams = await database
      .select({ id: schema.teams.id })
      .from(schema.teams)
      .where(
        and(
          eq(schema.teams.organizationId, input.organizationId),
          inArray(schema.teams.id, teamIds),
        ),
      );
    if (teams.length !== new Set(teamIds).size) {
      return err({
        code: "invalid_task_audience",
        message: "Every team must be a team of the workspace",
      });
    }
  }
  return ok(entries);
}

/** Writes a task's audience, replacing any it had. Call inside the transaction that made the task. */
export async function replaceTaskAudience(
  database: DatabaseClient,
  input: { organizationId: string; jobId: string; entries: TaskAudienceEntryInput[] },
): Promise<void> {
  await database
    .delete(schema.jobAudienceEntries)
    .where(eq(schema.jobAudienceEntries.jobId, input.jobId));
  if (input.entries.length === 0) {
    return;
  }
  await database.insert(schema.jobAudienceEntries).values(
    input.entries.map((entry, position) => ({
      organizationId: input.organizationId,
      position,
      jobId: input.jobId,
      kind: entry.kind,
      userId: entry.kind === "user" ? entry.userId : null,
      teamId: entry.kind === "team" ? entry.teamId : null,
      roles: entry.roles && entry.roles.length > 0 ? entry.roles : null,
    })),
  );
}

export type SetTaskAudienceError =
  | { code: "job_not_found" }
  | { code: "job_action_unavailable" }
  | TaskAudienceEntryError;

/**
 * A manager changes who a task is for: its audience and how it is given out. `direct` takes the
 * audience away, leaving the owner, if any, as the one person. Whoever owns the task keeps it;
 * the caller gives an open `auto` task with no owner to someone (`autoAssignTask`). Only a task
 * that can have an audience (`audienceTaskWhere`) and that `accessWhere` lets the person edit.
 */
export async function setTaskAudience(input: {
  organizationId: string;
  jobId: string;
  accessWhere: SQL;
  mode: "direct" | "claim" | "auto";
  strategy?: "least_busy" | "round_robin" | "first";
  entries: TaskAudienceEntryInput[];
  claimWithinHours?: number | null;
  actorUserId: string;
  database?: DatabaseClient;
}): Promise<
  Result<
    {
      id: string;
      projectId: string | null;
      kind: string;
      inputPayload: unknown;
      ownerUserId: string | null;
      entries: TaskAudienceEntryInput[];
    },
    SetTaskAudienceError
  >
> {
  const database = input.database ?? db;
  let entries: TaskAudienceEntryInput[] = [];
  if (input.mode !== "direct") {
    const validated = await validateTaskAudience({
      organizationId: input.organizationId,
      entries: input.entries,
      database,
    });
    if (isErr(validated)) {
      return err(validated.error);
    }
    entries = validated.value;
  }
  return database.transaction(async (tx) => {
    const [job] = await tx
      .select({
        id: schema.jobs.id,
        projectId: schema.jobs.projectId,
        kind: schema.jobs.kind,
        inputPayload: schema.jobs.inputPayload,
        ownerUserId: schema.jobs.ownerUserId,
        canHaveAudience: sql<boolean>`${audienceTaskWhere({ organizationId: input.organizationId })}`,
      })
      .from(schema.jobs)
      .where(and(eq(schema.jobs.id, input.jobId), input.accessWhere))
      .limit(1)
      .for("update", { of: schema.jobs });
    if (!job) {
      return err({ code: "job_not_found" as const });
    }
    if (!job.canHaveAudience) {
      return err({ code: "job_action_unavailable" as const });
    }
    await updateJobs(tx, {
      actorUserId: input.actorUserId,
      set: {
        assignmentMode: input.mode,
        autoStrategy: input.mode === "auto" ? (input.strategy ?? "least_busy") : null,
        claimWithinHours: input.mode === "direct" ? null : (input.claimWithinHours ?? null),
        // The owner stays: changing who a task is for does not take it off them.
        ownerTeamId: null,
        updatedAt: new Date(),
      },
      where: eq(schema.jobs.id, job.id),
    });
    await replaceTaskAudience(tx, {
      organizationId: input.organizationId,
      jobId: job.id,
      entries,
    });
    const { canHaveAudience: _canHaveAudience, ...task } = job;
    return ok({ ...task, entries });
  });
}

export type TaskAudienceSummary = {
  mode: "direct" | "claim" | "auto";
  entries: Array<{
    kind: "user" | "team";
    id: string;
    name: string;
    roles: TaskAudienceRole[] | null;
  }>;
};

/** The audience of each task, with names, for its page and the job list. */
export async function describeTaskAudiences(input: {
  organizationId: string;
  jobIds: string[];
  database?: DatabaseClient;
}): Promise<Map<string, TaskAudienceSummary["entries"]>> {
  const out = new Map<string, TaskAudienceSummary["entries"]>();
  if (input.jobIds.length === 0) {
    return out;
  }
  const rows = await (input.database ?? db)
    .select({
      jobId: schema.jobAudienceEntries.jobId,
      kind: schema.jobAudienceEntries.kind,
      userId: schema.jobAudienceEntries.userId,
      teamId: schema.jobAudienceEntries.teamId,
      roles: schema.jobAudienceEntries.roles,
      userName: sql<
        string | null
      >`coalesce(nullif(trim(concat_ws(' ', ${schema.users.firstName}, ${schema.users.lastName})), ''), ${schema.users.email})`,
      teamName: schema.teams.name,
    })
    .from(schema.jobAudienceEntries)
    .leftJoin(schema.users, eq(schema.users.id, schema.jobAudienceEntries.userId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.jobAudienceEntries.teamId))
    .where(
      and(
        eq(schema.jobAudienceEntries.organizationId, input.organizationId),
        inArray(schema.jobAudienceEntries.jobId, input.jobIds),
      ),
    )
    .orderBy(schema.jobAudienceEntries.kind, schema.jobAudienceEntries.createdAt);
  for (const row of rows) {
    const id = row.kind === "user" ? row.userId : row.teamId;
    if (!id) continue;
    const list = out.get(row.jobId) ?? [];
    list.push({
      kind: row.kind,
      id,
      name: (row.kind === "user" ? row.userName : row.teamName) ?? "",
      roles: row.roles,
    });
    out.set(row.jobId, list);
  }
  return out;
}

type ClaimedTask = {
  id: string;
  projectId: string | null;
  kind: string;
  ownerUserId: string | null;
  inputPayload: unknown;
  assignmentMode: "direct" | "claim" | "auto";
};

/** The unclaimed task with this id when the person may claim it, or null. */
export async function findAvailableTask(input: {
  organizationId: string;
  userId: string;
  jobId: string;
  database?: DatabaseClient;
}): Promise<{ jobId: string; projectId: string } | null> {
  const [job] = await (input.database ?? db)
    .select({ id: schema.jobs.id, projectId: schema.jobs.projectId })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, input.jobId), availableTaskWhere(input)))
    .limit(1);
  return job?.projectId ? { jobId: job.id, projectId: job.projectId } : null;
}

export type ClaimTaskError =
  | { code: "job_not_found" }
  | { code: "job_action_unavailable" }
  | { code: "task_already_claimed" }
  | { code: "not_in_task_audience" };

const claimedTaskColumns = {
  id: schema.jobs.id,
  projectId: schema.jobs.projectId,
  kind: schema.jobs.kind,
  ownerUserId: schema.jobs.ownerUserId,
  inputPayload: schema.jobs.inputPayload,
  assignmentMode: schema.jobs.assignmentMode,
};

/**
 * The person takes an unclaimed task. One update that checks the task is still unclaimed and the
 * person still eligible, so of two people claiming at once one wins and the other gets
 * `task_already_claimed`. A waiting task can be claimed before it opens.
 */
export async function claimTask(input: {
  organizationId: string;
  jobId: string;
  userId: string;
  database?: DatabaseClient;
}): Promise<Result<ClaimedTask, ClaimTaskError>> {
  const database = input.database ?? db;
  const [claimed] = await updateJobs(database, {
    actorUserId: input.userId,
    set: { ownerUserId: input.userId, assigneeType: "user", updatedAt: new Date() },
    where: and(
      eq(schema.jobs.id, input.jobId),
      availableTaskWhere({ organizationId: input.organizationId, userId: input.userId }),
    ),
    returning: claimedTaskColumns,
  });
  if (claimed) {
    return ok(claimed);
  }
  return err(await explainUnavailableTask({ ...input, database }));
}

async function explainUnavailableTask(input: {
  organizationId: string;
  jobId: string;
  database: DatabaseClient;
}): Promise<ClaimTaskError> {
  const [job] = await input.database
    .select({
      ownerUserId: schema.jobs.ownerUserId,
      claimable: sql<boolean>`${audienceTaskWhere({ organizationId: input.organizationId })} and ${schema.jobs.assignmentMode} = 'claim'`,
    })
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.organizationId, input.organizationId)),
    )
    .limit(1);
  // The claim update checked eligibility; what is left is why it found no row.
  if (!job) return { code: "job_not_found" };
  if (!job.claimable) return { code: "job_action_unavailable" };
  if (job.ownerUserId) return { code: "task_already_claimed" };
  return { code: "not_in_task_audience" };
}

export type ReleaseTaskError = { code: "job_not_found" } | { code: "job_action_unavailable" };

/**
 * The owner gives a task with an audience back to it, before marking it done. A claim task goes
 * back to the audience and everyone eligible is told again (`job_available`, from the owner
 * change); the caller assigns an `auto` task again, leaving the person out (`autoAssignTask`). A
 * manager takes a task off its owner with the ordinary owner change.
 */
export async function releaseTask(input: {
  organizationId: string;
  jobId: string;
  userId: string;
  database?: DatabaseClient;
}): Promise<Result<ClaimedTask, ReleaseTaskError>> {
  const database = input.database ?? db;
  const [released] = await updateJobs(database, {
    actorUserId: input.userId,
    set: { ownerUserId: null, assigneeType: null, updatedAt: new Date() },
    where: and(
      eq(schema.jobs.id, input.jobId),
      eq(schema.jobs.ownerUserId, input.userId),
      inArray(schema.jobs.assignmentMode, ["claim", "auto"]),
      audienceTaskWhere({ organizationId: input.organizationId }),
    ),
    returning: claimedTaskColumns,
  });
  if (released) {
    return ok(released);
  }
  const [job] = await database
    .select({ ownerUserId: schema.jobs.ownerUserId })
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.organizationId, input.organizationId)),
    )
    .limit(1);
  return err(
    job?.ownerUserId === input.userId
      ? { code: "job_action_unavailable" as const }
      : { code: "job_not_found" as const },
  );
}
