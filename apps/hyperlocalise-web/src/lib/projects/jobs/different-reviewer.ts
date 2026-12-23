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
import { sql, type SQL } from "drizzle-orm";

import type { DatabaseClient } from "@/lib/database/client";

/**
 * Who may not own a task that comes after another job (`jobs.after_job_id`):
 *
 * - `none`: nobody beyond the task's `excluded_user_ids`;
 * - `previous`: the owner of the job right before it (`jobs.exclude_after_job_owner`);
 * - `all_earlier`: the owner of every job reached by following `after_job_id` back, at most
 *   `MAX_EARLIER_STEPS` jobs (`jobs.exclude_all_earlier_owners`). Jobs with no person as owner,
 *   such as AI jobs, are skipped.
 *
 * Checked whenever someone could become the owner (`eligibilitySql` in `task-audience.ts`), not
 * when the task is made, because earlier owners are often unknown then. The Go copy is
 * `EligibleOwnerSQLFor` in `internal/taskaudience/taskaudience.go`. Keep them in step.
 */
export const DIFFERENT_REVIEWER_MODES = ["none", "previous", "all_earlier"] as const;
export type DifferentReviewer = (typeof DIFFERENT_REVIEWER_MODES)[number];

/** How far back `all_earlier` looks: a job template has at most 10 steps. */
export const MAX_EARLIER_STEPS = 10;

/** Reads a stored or requested setting; `true` is the older yes/no setting, which meant `previous`. */
export function normalizeDifferentReviewer(
  value: boolean | DifferentReviewer | null | undefined,
): DifferentReviewer {
  if (value === true) {
    return "previous";
  }
  if (value === "previous" || value === "all_earlier") {
    return value;
  }
  return "none";
}

/** The `jobs` columns for a setting. A task that comes after nothing excludes nobody. */
export function differentReviewerColumns(
  value: boolean | DifferentReviewer | null | undefined,
  afterJobId: string | null | undefined,
): { excludeAfterJobOwner: boolean; excludeAllEarlierOwners: boolean } {
  const mode = afterJobId ? normalizeDifferentReviewer(value) : "none";
  return {
    excludeAfterJobOwner: mode !== "none",
    excludeAllEarlierOwners: mode === "all_earlier",
  };
}

/**
 * True when `user` owns a job before `job` that `job`'s setting rules out. `job` is a `jobs` row
 * alias in the enclosing query; both arguments are SQL expressions.
 */
function excludedAsEarlierOwnerSql(input: { job: SQL; user: SQL }): SQL {
  const { job, user } = input;
  return sql`(
      (${job}.exclude_after_job_owner and not ${job}.exclude_all_earlier_owners and exists (
        select 1 from jobs tpj where tpj.id = ${job}.after_job_id and tpj.owner_user_id = ${user}
      ))
      or (${job}.exclude_all_earlier_owners and exists (
        with recursive earlier(id, depth) as (
          select ${job}.after_job_id, 1
          union all
          select ej.after_job_id, e.depth + 1 from jobs ej join earlier e on ej.id = e.id
          where ej.after_job_id is not null and e.depth < ${sql.raw(String(MAX_EARLIER_STEPS))}
        )
        select 1 from earlier e join jobs eo on eo.id = e.id where eo.owner_user_id = ${user}
      ))
    )`;
}

/**
 * True when `user` owns a job after `job` whose setting rules out `job`'s owner. A waiting task can
 * be claimed before it opens, so without this its owner could then take a step before it and review
 * their own work. Giving the later task back makes them free again, and so does cancelling it.
 */
function excludedAsLaterOwnerSql(input: { job: SQL; user: SQL }): SQL {
  const { job, user } = input;
  return sql`exists (
      with recursive later(id, depth) as (
        select lj.id, 1 from jobs lj where lj.after_job_id = ${job}.id
        union all
        select lj.id, l.depth + 1 from jobs lj join later l on lj.after_job_id = l.id
        where l.depth < ${sql.raw(String(MAX_EARLIER_STEPS))}
      )
      select 1 from later l join jobs lo on lo.id = l.id
      where lo.owner_user_id = ${user} and lo.status <> 'cancelled'
        and (lo.exclude_all_earlier_owners or (lo.exclude_after_job_owner and l.depth = 1))
    )`;
}

/**
 * True when `user` may never own `job`: left out by `excluded_user_ids`, the owner of an earlier
 * job its setting rules out, or the owner of a later job whose setting rules this one out. The same
 * rule as `ExcludedOwnerSQLFor` in internal/taskaudience/taskaudience.go.
 */
export function excludedOwnerSql(input: { job: SQL; user: SQL }): SQL {
  return sql`(${input.user} = any(${input.job}.excluded_user_ids)
    or ${excludedAsEarlierOwnerSql(input)}
    or ${excludedAsLaterOwnerSql(input)})`;
}

/**
 * The people who may not own a task that comes after `afterJobId` with this setting: the owners
 * of the jobs before it, as `excludedAsEarlierOwnerSql` works them out. Used to refuse a named
 * assignee when the task is made.
 */
export async function earlierOwnerUserIds(
  db: DatabaseClient,
  input: {
    organizationId: string;
    afterJobId: string;
    differentReviewer: boolean | DifferentReviewer | null | undefined;
  },
): Promise<string[]> {
  const mode = normalizeDifferentReviewer(input.differentReviewer);
  if (mode === "none") {
    return [];
  }
  const depth = mode === "previous" ? 1 : MAX_EARLIER_STEPS;
  const result = await db.execute<{ owner_user_id: string }>(sql`
      with recursive earlier(id, depth) as (
        select ${input.afterJobId}::text, 1
        union all
        select ej.after_job_id, e.depth + 1 from jobs ej join earlier e on ej.id = e.id
        where ej.after_job_id is not null and e.depth < ${depth}
      )
      select distinct eo.owner_user_id from earlier e
      join jobs eo on eo.id = e.id
      where eo.organization_id = ${input.organizationId} and eo.owner_user_id is not null
    `);
  return result.rows.map((row) => row.owner_user_id);
}
