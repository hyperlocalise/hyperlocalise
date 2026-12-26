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

import { usageFeatureIds } from "@/lib/billing/autumn-ids";
import { db } from "@/lib/database/client";

const AVERAGED_RUNS = 10;
const MAX_AGE_DAYS = 90;
const MONTH_DAYS = 30;
/** Fewer days say little about a month. */
const MIN_DAYS_FOR_A_MONTH = 7;

export type PastAutomationCost = {
  /** What one run cost on average. Null when no run was charged yet. */
  runUsd: number | null;
  /** How many of the last runs that is from. */
  runs: number;
  /** How many runs a month has at the pace of late. Null when it is too new to say. */
  runsPerMonth: number | null;
};

/**
 * What the last runs of an automation were charged for its agent and the agent's tools. Those
 * charges carry the run's id in their key: `workspace-automation:<run>:agent_runs:ai_tokens`, or
 * `workspace-crowdin:<run>:…` for a tool. Translations are charged on their own and aren't in here.
 */
export async function readPastAutomationCost(input: {
  organizationId: string;
  automationId: string;
}): Promise<PastAutomationCost> {
  const { rows } = await db.execute<{
    average: string | null;
    runs: number;
    month_runs: number;
    age_days: number | null;
  }>(sql`
    with charges as (
      select split_part(operation_key, ':', 2) as run_id,
        sum(amount_usd) as charged,
        -- A row that is not priced yet has nulls, which bool_and would skip.
        bool_and(coalesce(status = 'tracking_succeeded' and amount_usd is not null, false)) as priced
      from usage_events
      where organization_id = ${input.organizationId}::uuid
        and feature_id = ${usageFeatureIds.aiTokens}
        and operation_key like 'workspace-%'
        and created_at > now() - make_interval(days => ${MAX_AGE_DAYS})
      group by 1
    ), runs as (
      select charges.charged, charges.priced, run.created_at,
        row_number() over (partition by charges.priced order by run.created_at desc) as place
      from charges
      join workspace_automation_runs run on run.id::text = charges.run_id
      where run.automation_id = ${input.automationId}::uuid
        and run.organization_id = ${input.organizationId}::uuid
    )
    select
      (avg(charged) filter (where priced and place <= ${AVERAGED_RUNS}))::text as average,
      (count(*) filter (where priced and place <= ${AVERAGED_RUNS}))::int as runs,
      (count(*) filter (where created_at > now() - make_interval(days => ${MONTH_DAYS})))::int
        as month_runs,
      (extract(epoch from now() - (
        select created_at from workspace_automations where id = ${input.automationId}::uuid
      )) / 86400)::float8 as age_days
    from runs`);
  const row = rows[0];
  const days = Math.min(MONTH_DAYS, row?.age_days ?? 0);
  return {
    runUsd: row?.average ? Number(row.average) : null,
    runs: row?.runs ?? 0,
    runsPerMonth: row && days >= MIN_DAYS_FOR_A_MONTH ? (row.month_runs * MONTH_DAYS) / days : null,
  };
}
