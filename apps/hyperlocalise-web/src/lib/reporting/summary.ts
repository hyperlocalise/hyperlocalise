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
import { and, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";

import { reportingStart } from "./reporting-start";

/**
 * The version of the daily summary's rules. A workspace whose summary was built under another
 * version is rebuilt in full, so raising this is how a change to the rules reaches old days.
 */
export const SUMMARY_VERSION = 5;

const logger = createLogger("reporting-summary");

/**
 * Marks strings for their summary counts to be worked out again. Called inside the transaction of
 * the write it follows, so the mark commits with the write. Only the strings written need a mark:
 * a refresh reads every analysis of a marked string in the project, in any task and language.
 */
export async function markSummaryStrings(
  database: DatabaseClient,
  organizationId: string,
  projectId: string | null,
  segmentIds: Iterable<string>,
) {
  const unique = [...new Set(segmentIds)];
  if (!projectId || unique.length === 0) return;
  await database.execute(sql`
    insert into reporting_summary_strings (organization_id, project_id, segment_id)
    select ${organizationId}, ${projectId}, segment_id
    from unnest(${sql.param(unique)}::text[]) as marked(segment_id)
  `);
}

const UNITS = [
  ["words", "coalesce(words, 0)"],
  ["strings", "1"],
  ["characters", "coalesce(characters, 0)"],
  ["characters_with_spaces", "coalesce(characters_with_spaces, 0)"],
] as const;

/**
 * Every summary measure, with how an arrival (a current analysis) and a finished string (a
 * completion) count towards it. Arrivals see `representative`, `done`, `abandoned` and the
 * analysis's counts; finished strings see `finished_by`, `finished_unchanged` and the counts of
 * the analysis they finished. Each is multiplied by `sign`: +1 for how an analysis counts now, -1
 * for how it counted before.
 */
const MEASURES: { column: string; arrival: string; finished: string }[] = [
  ...UNITS.map(([unit, value]) => ({
    column: `source_${unit}`,
    arrival: `case when representative then ${value} else 0 end`,
    finished: "0",
  })),
  ...UNITS.map(([unit, value]) => ({ column: `arrived_${unit}`, arrival: value, finished: "0" })),
  {
    column: "arrived_uncounted",
    arrival: "case when words is null then 1 else 0 end",
    finished: "0",
  },
  ...UNITS.map(([unit, value]) => ({
    column: `arrived_done_${unit}`,
    arrival: `case when done then ${value} else 0 end`,
    finished: "0",
  })),
  ...UNITS.map(([unit, value]) => ({
    column: `abandoned_${unit}`,
    arrival: `case when abandoned then ${value} else 0 end`,
    finished: "0",
  })),
  ...UNITS.map(([unit, value]) => ({ column: `finished_${unit}`, arrival: "0", finished: value })),
  ...UNITS.map(([unit, value]) => ({
    column: `finished_by_person_${unit}`,
    arrival: "0",
    finished: `case when finished_by is not null then ${value} else 0 end`,
  })),
  ...UNITS.map(([unit, value]) => ({
    column: `finished_unchanged_${unit}`,
    arrival: "0",
    finished: `case when finished_unchanged then ${value} else 0 end`,
  })),
];
const MEASURE_COLUMNS = MEASURES.map((measure) => measure.column);
const signed = (value: string, column: string) => `sign * (${value}) as ${column}`;
const ARRIVAL_MEASURES = MEASURES.map((m) => signed(m.arrival, m.column)).join(", ");
const FINISHED_MEASURES = MEASURES.map((m) => signed(m.finished, m.column)).join(", ");

/** The measures `reporting_daily_by_person` keeps: a person's finished and kept-unchanged work. */
const PERSON_COLUMNS = UNITS.flatMap(([unit]) => [
  `finished_${unit}`,
  `finished_unchanged_${unit}`,
]);
const PERSON_MEASURES = MEASURES.filter((measure) => PERSON_COLUMNS.includes(measure.column))
  .map((measure) => signed(measure.finished, measure.column))
  .join(", ");

/** The measures `reporting_current_by_project` keeps. */
const CURRENT_COLUMNS = [
  ...UNITS.flatMap(([unit]) => [`arrived_${unit}`, `arrived_done_${unit}`]),
  "arrived_uncounted",
];
const CURRENT_MEASURES = MEASURES.filter((measure) => CURRENT_COLUMNS.includes(measure.column))
  .map((measure) => signed(measure.arrival, measure.column))
  .join(", ");

/** How an analysis counts, as `reporting_counted_analyses` keeps it. */
const COUNTED_COLUMNS = [
  "payable",
  "arrived",
  "representative",
  "done",
  "abandoned",
  "project_arrived",
  "project_representative",
  "project_done",
  "project_abandoned",
  "newest",
  "finished_day",
  "finished_by",
  "finished_source",
  "finished_unchanged",
  "finished_post_edit_bucket",
];
/** What the summary needs of the analysis itself, which never changes. */
const ANALYSIS_COLUMNS = [
  "job_id",
  "source_locale",
  "target_locale",
  "step",
  "bucket",
  "day",
  "words",
  "characters",
  "characters_with_spaces",
];
const columnsOf = (alias: string, columns: string[]) =>
  columns.map((column) => `${alias}.${column}`).join(", ");

/**
 * The most strings one refresh takes. Each brings its analyses in every language and task, so
 * this bounds what one transaction reads and holds, however much is waiting.
 */
const MAX_STRINGS_PER_REFRESH = 5_000;

/** The analyses that each step of finishing a rebuild adds, plus any made at the same time. */
const ANALYSES_PER_STEP = 200_000;
/**
 * The longest one statement of a refresh may run. Below the database's own 120 s cap and well
 * inside the cron run's budget, so a project too big to refresh is given up on and passed over,
 * rather than holding the run and being tried first again on every run.
 */
const STATEMENT_TIMEOUT_MS = 90_000;
/** Postgres's `query_canceled`, which a statement past `statement_timeout` ends with. */
const QUERY_CANCELED = "57014";
/**
 * How often every string of a project that changed is counted from the start, which repairs a
 * number that something other than Reports' own writes made wrong.
 */
const REBUILD_AFTER_DAYS = 7;
/**
 * A running job writes a project's strings over and over, language by language, and each write
 * marks them. With this many marks or more, the project waits for its running jobs to end, so a
 * large job's strings are counted once and not on every run. Fewer are cheap to count at once.
 */
const MARKS_WORTH_HOLDING = 1_000;
/** The longest a project waits for that, so that a long or stuck job cannot leave Reports old. */
const MAX_HOLD_MINUTES = 60;
/** Projects being rebuilt at once by that rule, so the rebuilds spread over the runs. */
const MAX_DUE_REBUILDS = 5;

function isQueryCanceled(error: unknown): boolean {
  let at: unknown = error;
  while (typeof at === "object" && at !== null) {
    if ("code" in at && at.code === QUERY_CANCELED) return true;
    at = "cause" in at ? at.cause : undefined;
  }
  return false;
}

type SummaryProject = { organizationId: string; projectId: string };

export type StringsRefresh =
  /** `more` when the project may have marked strings left, or a rebuild to finish. */
  | { outcome: "refreshed"; strings: number; more: boolean }
  /** `finishing` when it was adding up or replacing the summary rows at the end of a rebuild. */
  | { outcome: "timed_out"; finishing: boolean }
  | { outcome: "busy" };

/**
 * Counts one batch of a project's marked strings again and removes their marks. The summary rows
 * change by the difference between how each analysis counts now and how it was last counted, so
 * the cost follows the strings that changed and not the size of their day or project.
 *
 * Returns "busy" at once when another refresh holds the project, and "timed_out", with nothing
 * changed, when a statement runs past `STATEMENT_TIMEOUT_MS`.
 */
export async function refreshStrings(
  input: SummaryProject & {
    /** Overrides `MAX_STRINGS_PER_REFRESH`. */
    maxStrings?: number;
    /** Overrides `ANALYSES_PER_STEP`. */
    analysesPerStep?: number;
    /** Overrides `STATEMENT_TIMEOUT_MS`, so tests can run past it. */
    statementTimeoutMs?: number;
  },
  database: DatabaseClient = db,
): Promise<StringsRefresh> {
  const progress = { finishing: false };
  try {
    return await refreshStringsInTransaction(input, database, progress);
  } catch (error) {
    // The transaction rolled back, so the strings stay marked for a later run.
    if (isQueryCanceled(error)) return { outcome: "timed_out", finishing: progress.finishing };
    throw error;
  }
}

async function refreshStringsInTransaction(
  input: Parameters<typeof refreshStrings>[0],
  database: DatabaseClient,
  progress: { finishing: boolean },
): Promise<StringsRefresh> {
  const { organizationId, projectId } = input;
  return database.transaction(async (tx) => {
    await tx.execute(sql`
      select set_config('statement_timeout', ${String(input.statementTimeoutMs ?? STATEMENT_TIMEOUT_MS)}, true),
        set_config('work_mem', '32MB', true)
    `);
    const lockKey = `reporting-summary:${organizationId}:${projectId}`;
    const [lock] = (
      await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtextextended(${lockKey}, 0)) as locked`,
      )
    ).rows;
    if (!lock?.locked) return { outcome: "busy" };
    const [state] = (
      await tx.execute<{
        rebuilding: boolean;
        rebuiltUntil: string | null;
        stringLimit: number | null;
      }>(sql`
        select rebuilding, string_limit as "stringLimit",
          -- As text, because a JavaScript date drops the microseconds.
          rebuilt_until::text as "rebuiltUntil"
        from reporting_summary_projects where project_id = ${projectId}
      `)
    ).rows;
    const rebuilding = state?.rebuilding ?? false;
    const most = input.maxStrings ?? MAX_STRINGS_PER_REFRESH;
    const limit = Math.min(state?.stringLimit ?? most, most);

    // The marks go before the strings are read: a write that commits later leaves its own mark,
    // and one that committed before is seen by the reads below.
    await tx.execute(
      sql`create temp table reporting_summary_taken (
        segment_id text primary key, segment_no integer generated always as identity
      ) on commit drop`,
    );
    const { rowCount } = await tx.execute(sql`
      with batch as (
        select distinct segment_id from reporting_summary_strings
        where organization_id = ${organizationId} and project_id = ${projectId}
        order by segment_id limit ${limit}
      ), taken as (
        delete from reporting_summary_strings s using batch
        where s.organization_id = ${organizationId} and s.project_id = ${projectId}
          and s.segment_id = batch.segment_id
        returning s.segment_id
      )
      insert into reporting_summary_taken (segment_id) select distinct segment_id from taken
    `);
    const strings = rowCount ?? 0;
    // Once a rebuild has no string left to count, each refresh adds up one step of its new rows,
    // and the last puts them in place. A run that is cut off so continues where it stopped.
    const finishing = rebuilding && strings === 0;
    const rebuiltUntil = state?.rebuiltUntil ?? null;
    const replacing = finishing && rebuiltUntil === "infinity";
    const more = strings >= limit || (rebuilding && !replacing);
    let nextRebuiltUntil = rebuiltUntil;
    if (strings === 0 && !finishing) return { outcome: "refreshed", strings, more };
    if (finishing) {
      progress.finishing = true;
      if (replacing) {
        await replaceSummaryRows(tx, input);
        nextRebuiltUntil = null;
      } else {
        const perStep = input.analysesPerStep ?? ANALYSES_PER_STEP;
        nextRebuiltUntil = await addUpRebuiltRows(tx, input, rebuiltUntil, perStep);
      }
    } else {
      await tx.execute(sql`analyze reporting_summary_taken`);
      await workOutChanges(tx, input);
      // While a project is being rebuilt its rows wait for the last string.
      if (!rebuilding) await applyChanges(tx, input);
      await tx.execute(sql`
        insert into reporting_counted_analyses (analysis_id, ${sql.raw(COUNTED_COLUMNS.join(", "))})
        select id, ${sql.raw(COUNTED_COLUMNS.join(", "))} from reporting_summary_changes where sign = 1
        on conflict (analysis_id) do update
        set ${sql.raw(COUNTED_COLUMNS.map((column) => `${column} = excluded.${column}`).join(", "))}
      `);
      if (rebuilding && rebuiltUntil) {
        // The rebuild has passed these analyses. It finds the later ones as counted just now.
        await tx.execute(sql`
          delete from reporting_summary_changes c using reporting_summary_analyses a
          where a.id = c.id and a.created_at > ${rebuiltUntil}::timestamptz
        `);
        await addRebuiltRows(tx, input);
      }
    }

    // From `projects`, as the project may have been deleted meanwhile. Another run may have started
    // a rebuild since the row was read above. It starts from null, which is then kept.
    const sameRebuild = sql`p.rebuilt_until is not distinct from ${rebuiltUntil}::timestamptz`;
    await tx.execute(sql`
      insert into reporting_summary_projects as p (organization_id, project_id)
      select organization_id, id from projects where id = ${projectId}
      on conflict (project_id) do update set
        refreshed_at = now(),
        timed_out_at = null,
        string_limit = case when p.string_limit * 2 < ${MAX_STRINGS_PER_REFRESH}
          then p.string_limit * 2 end,
        rebuilding = p.rebuilding and not (${replacing} and ${sameRebuild}),
        rebuilt_until = case when ${sameRebuild} then ${nextRebuiltUntil}::timestamptz
          else p.rebuilt_until end,
        rebuilt_at = case when ${replacing} then now() else p.rebuilt_at end
    `);
    return { outcome: "refreshed", strings, more };
  });
}

/**
 * Every analysis of the taken strings in the project, looked up by index one string at a time.
 *
 * `offset 0` keeps the planner from turning the lookups into a plain join. It expects far more
 * analyses per string than most strings have, so for a plain join it reads nearly all of the
 * workspace's analyses instead. BenchmarkDatabaseReportingSummaryStrings in go-svc times a copy of
 * this query, so change both.
 */
export function analysesOfTakenStrings({ organizationId, projectId }: SummaryProject): SQL {
  return sql`
    select a.id, a.job_id, t.segment_no, a.source_revision, a.source_locale, a.target_locale,
      a.step, a.bucket, a.billable, a.is_current, a.words, a.characters, a.characters_with_spaces,
      a.created_at
    from reporting_summary_taken t
    cross join lateral (
      select * from reporting_analyses
      where organization_id = ${organizationId} and project_id = ${projectId}
        and segment_id = t.segment_id
      offset 0
    ) a
  `;
}

/**
 * Fills `reporting_summary_changes` with the analyses of the taken strings that count differently
 * from how they were last counted: a row with sign 1 for how each counts now, and one with sign
 * -1 for how it was counted before. Every rule of the summary looks at one string of one project
 * at a time, so reading all analyses of the taken strings is enough to apply them.
 */
async function workOutChanges(tx: DatabaseClient, { organizationId, projectId }: SummaryProject) {
  await tx.execute(sql`
    create temp table reporting_summary_analyses on commit drop as
    ${analysesOfTakenStrings({ organizationId, projectId })}
  `);
  // Measured, as the joins below depend on how many rows it holds: a string can be in one
  // analysis or, with many languages and tasks, in hundreds.
  await tx.execute(sql`analyze reporting_summary_analyses`);
  // Sorting for the windows is most of the work. So each partition starts with the string's
  // number, which is quicker to compare than its text, and compares the other texts by their
  // bytes: a partition only needs equal values together. The `order by`s choose which analysis
  // counts, so they keep the database's own order.
  await tx.execute(sql`
    create temp table reporting_summary_counts on commit drop as
    with analyses as (
      select a.*, c.id is not null as is_done, c.created_at as finished_at, c.actor_user_id,
        c.source, c.unchanged, c.post_edit_bucket,
        -- A deleted task has no status: it is closed, not open.
        (a.job_id is null or coalesce(j.status in ('queued', 'running', 'waiting_for_review'), false))
          as is_open
      from reporting_summary_analyses a
      left join jobs j on j.id = a.job_id
      left join reporting_activity c on c.organization_id = ${organizationId}
        and c.operation_key = 'completion:' || a.id || ':' || a.step
    )
    select id, ${sql.raw(ANALYSIS_COLUMNS.filter((column) => column !== "day").join(", "))},
      (created_at at time zone 'UTC')::date as day,
      billable as payable,
      is_current as arrived,
      -- Source counts each text once however many languages it goes into: only on the earliest
      -- current analysis of the same task, string, text and step.
      is_current and row_number() over (
        partition by segment_no, is_current, source_revision collate "C", step collate "C",
          job_id collate "C"
        order by created_at, target_locale, id
      ) = 1 as representative,
      is_done as done,
      -- A task's unfinished string is abandoned once the task is no longer open: failed,
      -- cancelled, deleted, or marked done with the string left over, since no more work will
      -- come from a task that has ended.
      not is_done and not is_open as abandoned,
      -- The project counts each string once per text, language and step however many tasks hold
      -- it: on its earliest current analysis, done if any task finished it, abandoned if no open
      -- task holds it. Its source counts each text once across tasks and languages too.
      is_current and row_number() over (held order by created_at, id) = 1 as project_arrived,
      is_current and row_number() over (
        partition by segment_no, is_current, source_revision collate "C", step collate "C"
        order by created_at, target_locale, id
      ) = 1 as project_representative,
      bool_or(is_done) over held as project_done,
      not bool_or(is_done) over held and not bool_or(is_open) over held as project_abandoned,
      -- The project's current strings count each string once per language and step, whatever its
      -- text, on its newest current analysis.
      is_current and row_number() over (
        partition by segment_no, is_current, target_locale collate "C", step collate "C"
        order by created_at desc, id desc
      ) = 1 as newest,
      (finished_at at time zone 'UTC')::date as finished_day,
      actor_user_id as finished_by,
      case when is_done then coalesce(source, 'unknown') end as finished_source,
      case when is_done then coalesce(unchanged, false) end as finished_unchanged,
      case when is_done then coalesce(post_edit_bucket, '') end as finished_post_edit_bucket
    from analyses
    window held as (
      partition by segment_no, is_current, source_revision collate "C", step collate "C",
        target_locale collate "C"
    )
  `);
  await tx.execute(sql`analyze reporting_summary_counts`);
  const now = columnsOf("n", COUNTED_COLUMNS);
  const before = columnsOf("o", COUNTED_COLUMNS);
  const both = COUNTED_COLUMNS.map((c) => `n.${c} as now_${c}, o.${c} as before_${c}`).join(", ");
  const either = COUNTED_COLUMNS.map(
    (c) => `case when sign = 1 then now_${c} else before_${c} end as ${c}`,
  ).join(", ");
  // The last counts are read once for both signs: the table holds every analysis ever counted.
  await tx.execute(sql`
    create temp table reporting_summary_changes on commit drop as
    with changed as (
      select n.id, ${sql.raw(columnsOf("n", ANALYSIS_COLUMNS))}, ${sql.raw(both)},
        o.analysis_id is not null as was_counted
      from reporting_summary_counts n
      left join reporting_counted_analyses o on o.analysis_id = n.id
      where o.analysis_id is null or (${sql.raw(now)}) is distinct from (${sql.raw(before)})
    )
    select sign, id, ${sql.raw(ANALYSIS_COLUMNS.join(", "))}, ${sql.raw(either)}
    from changed cross join (values (1), (-1)) signs (sign)
    where sign = 1 or was_counted
  `);
}

/**
 * Adds how the next `perStep` analyses after `rebuiltUntil` were counted to the new rows of a
 * rebuild. The analyses are taken by when they were made, so that no transaction grows with the
 * project. Returns until when they are added up now: `infinity` once all are.
 */
async function addUpRebuiltRows(
  tx: DatabaseClient,
  project: SummaryProject,
  rebuiltUntil: string | null,
  perStep: number,
): Promise<string> {
  const { organizationId, projectId } = project;
  if (rebuiltUntil === null) {
    // Left by a rebuild that was started again.
    await tx.execute(sql`
      delete from reporting_summary_rebuilt_rows where project_id = ${projectId}
    `);
  }
  const after = rebuiltUntil ?? "-infinity";
  const [step] = (
    await tx.execute<{ until: string }>(sql`
      select coalesce((
        select created_at from reporting_analyses
        where organization_id = ${organizationId} and project_id = ${projectId}
          and created_at > ${after}::timestamptz
        order by created_at offset ${perStep - 1} limit 1
      ), 'infinity')::text as until
    `)
  ).rows;
  const until = step?.until ?? "infinity";
  await tx.execute(sql`
    create temp table reporting_summary_changes on commit drop as
    select 1 as sign, a.id,
      ${sql.raw(
        columnsOf("a", ANALYSIS_COLUMNS).replace(
          "a.day",
          "(a.created_at at time zone 'UTC')::date as day",
        ),
      )},
      ${sql.raw(columnsOf("o", COUNTED_COLUMNS))}
    from reporting_analyses a join reporting_counted_analyses o on o.analysis_id = a.id
    where a.organization_id = ${organizationId} and a.project_id = ${projectId}
      and a.created_at > ${after}::timestamptz and a.created_at <= ${until}::timestamptz
  `);
  await addRebuiltRows(tx, project);
  return until;
}

/** Adds the changed analyses to the new rows of a rebuild. */
async function addRebuiltRows(tx: DatabaseClient, { projectId }: SummaryProject) {
  await tx.execute(sql`analyze reporting_summary_changes`);
  for (const summary of SUMMARY_TABLES) {
    await tx.execute(sql`
      insert into reporting_summary_rebuilt_rows (project_id, summary_table, counts)
      select ${projectId}, ${summary.table}, to_jsonb(delta) from (${changesOf(summary)}) delta
    `);
  }
}

/** Puts the new rows of a rebuild in the place of the project's summary rows. */
async function replaceSummaryRows(tx: DatabaseClient, project: SummaryProject) {
  const { organizationId, projectId } = project;
  for (const { table, keys, measures } of SUMMARY_TABLES) {
    await tx.execute(sql`
      delete from ${sql.raw(table)}
      where organization_id = ${organizationId} and project_id = ${projectId}
    `);
    const { sums, anyLeft } = sumsOf(measures);
    await tx.execute(sql`
      insert into ${sql.raw(table)}
        (organization_id, project_id, ${sql.raw([...keys, ...measures].join(", "))})
      select ${organizationId}, ${projectId}, ${sql.raw(columnsOf("counts", keys))}, ${sql.raw(sums)}
      from reporting_summary_rebuilt_rows r,
        jsonb_populate_record(null::${sql.raw(table)}, r.counts) counts
      where r.project_id = ${projectId} and r.summary_table = ${table}
      group by ${sql.raw(columnsOf("counts", keys))} having ${sql.raw(anyLeft)}
    `);
  }
  await tx.execute(sql`
    delete from reporting_summary_rebuilt_rows where project_id = ${projectId}
  `);
}

/**
 * The summary tables, each with the columns that tell its rows apart and what a changed analysis
 * adds to them. A row that only holds arrivals has "" as its source.
 */
const SUMMARY_TABLES: { table: string; keys: string[]; measures: string[]; facts: string }[] = [
  {
    table: "reporting_daily_by_task",
    keys: [
      "job_id",
      "source_locale",
      "target_locale",
      "step",
      "bucket",
      "source",
      "payable",
      "day",
    ],
    measures: MEASURE_COLUMNS,
    facts: `
      select job_id, source_locale, target_locale, step, bucket, '' as source, payable, day,
        ${ARRIVAL_MEASURES}
      from reporting_summary_changes where arrived
      union all
      select job_id, source_locale, target_locale, step, bucket, finished_source, payable,
        finished_day, ${FINISHED_MEASURES}
      from reporting_summary_changes where finished_day is not null`,
  },
  {
    table: "reporting_daily_by_project",
    keys: ["target_locale", "step", "bucket", "source", "day"],
    measures: MEASURE_COLUMNS,
    facts: `
      select target_locale, step, bucket, '' as source, day, ${ARRIVAL_MEASURES}
      from (
        select sign, target_locale, step, bucket, day, words, characters, characters_with_spaces,
          project_representative as representative, project_done as done,
          project_abandoned as abandoned
        from reporting_summary_changes where project_arrived
      ) strings
      union all
      select target_locale, step, bucket, finished_source, finished_day, ${FINISHED_MEASURES}
      from reporting_summary_changes where finished_day is not null`,
  },
  {
    // People's finished work, by who and by post-edit band, for the Contributors report.
    table: "reporting_daily_by_person",
    keys: [
      "job_id",
      "actor_user_id",
      "source_locale",
      "target_locale",
      "step",
      "bucket",
      "post_edit_bucket",
      "source",
      "day",
    ],
    measures: PERSON_COLUMNS,
    facts: `
      select job_id, finished_by as actor_user_id, source_locale, target_locale, step, bucket,
        finished_post_edit_bucket as post_edit_bucket, finished_source as source,
        finished_day as day, ${PERSON_MEASURES}
      from reporting_summary_changes where finished_day is not null and finished_by is not null`,
  },
  {
    // The project's current strings, so a whole project can be estimated without its days.
    table: "reporting_current_by_project",
    keys: ["source_locale", "target_locale", "step", "bucket"],
    measures: CURRENT_COLUMNS,
    facts: `
      select source_locale, target_locale, step, bucket, ${CURRENT_MEASURES}
      from reporting_summary_changes where newest`,
  },
];

/** The sums of a summary table's measures, and whether a row has anything left to count. */
function sumsOf(measures: string[]) {
  return {
    sums: measures.map((measure) => `sum(${measure})::integer as ${measure}`).join(", "),
    anyLeft: measures.map((measure) => `sum(${measure}) <> 0`).join(" or "),
  };
}

/** What `reporting_summary_changes` adds to each row of a summary table, less what cancels out. */
function changesOf({ keys, measures, facts }: (typeof SUMMARY_TABLES)[number]): SQL {
  const { sums, anyLeft } = sumsOf(measures);
  return sql.raw(`
    select ${keys.join(", ")}, ${sums} from (${facts}) facts
    group by ${keys.join(", ")} having ${anyLeft}
  `);
}

/** Adds what `reporting_summary_changes` holds to the project's rows of each summary table. */
async function applyChanges(tx: DatabaseClient, { organizationId, projectId }: SummaryProject) {
  await tx.execute(sql`analyze reporting_summary_changes`);
  for (const summary of SUMMARY_TABLES) {
    const { table, keys, measures } = summary;
    const columns = [...keys, ...measures].join(", ");
    const { sums, anyLeft } = sumsOf(measures);
    await tx.execute(sql`
      create temp table reporting_summary_delta on commit drop as ${changesOf(summary)}
    `);
    await tx.execute(sql`analyze reporting_summary_delta`);
    // Only the task can be null. Compared as text rather than with `is not distinct from`, which
    // the planner cannot hash or merge on.
    const sameRow = keys
      .map((key) =>
        key === "job_id"
          ? "coalesce(t.job_id, '') = coalesce(d.job_id, '')"
          : `t.${key} = d.${key}`,
      )
      .join(" and ");
    await tx.execute(sql`
      with before as (
        delete from ${sql.raw(table)} t using reporting_summary_delta d
        where t.organization_id = ${organizationId} and t.project_id = ${projectId}
          and ${sql.raw(sameRow)}
        returning ${sql.raw(columnsOf("t", [...keys, ...measures]))}
      )
      insert into ${sql.raw(table)} (organization_id, project_id, ${sql.raw(columns)})
      select ${organizationId}, ${projectId}, ${sql.raw(keys.join(", "))}, ${sql.raw(sums)}
      from (
        select ${sql.raw(columns)} from before
        union all
        select ${sql.raw(columns)} from reporting_summary_delta
      ) rows
      group by ${sql.raw(keys.join(", "))} having ${sql.raw(anyLeft)}
    `);
    await tx.execute(sql`drop table reporting_summary_delta`);
  }
}

export type SummaryRefreshResult = {
  stringsRefreshed: number;
  projectsSkipped: number;
  /** Marks left in the queue; a string marked twice counts twice. */
  stringsPending: number;
  workspacesQueuedForBuild: number;
};

/** Limits a query to the given workspaces, when any are given. */
function inOrganizations(column: string, organizationIds: string[] | undefined): SQL {
  return organizationIds
    ? sql`and ${sql.raw(column)} = any(${sql.param(organizationIds)}::uuid[])`
    : sql``;
}

/**
 * Turns days marked by a version of the app from before strings were marked into marks for every
 * string that arrived or was finished on them. The new version can run beside an old one during a
 * deployment, and the Go services are deployed on their own.
 */
async function markStringsOfMarkedDays(organizationIds: string[] | undefined) {
  const [marked] = (
    await db.execute(sql`
      select 1 from reporting_summary_queue
      where true ${inOrganizations("organization_id", organizationIds)} limit 1
    `)
  ).rows;
  if (!marked) return;
  await db.transaction(async (tx) => {
    // In a statement of its own, so the strings are read after every write whose mark it took. A
    // mark that a write is holding waits for the next run.
    await tx.execute(sql`
      create temp table reporting_summary_days on commit drop as
      select organization_id, project_id, day, marked_at from reporting_summary_queue limit 0
    `);
    await tx.execute(sql`
      with held as (
        select organization_id, project_id, day from reporting_summary_queue
        where true ${inOrganizations("organization_id", organizationIds)}
        for update skip locked
      ), taken as (
        delete from reporting_summary_queue q using held
        where q.organization_id = held.organization_id and q.project_id = held.project_id
          and q.day = held.day
        returning q.organization_id, q.project_id, q.day, q.marked_at
      )
      insert into reporting_summary_days select * from taken
    `);
    await tx.execute(sql`analyze reporting_summary_days`);
    await tx.execute(sql`
      insert into reporting_summary_strings (organization_id, project_id, segment_id, marked_at)
      select organization_id, project_id, segment_id, min(marked_at) from (
        select d.organization_id, d.project_id, a.segment_id, d.marked_at
        from reporting_summary_days d
        join reporting_analyses a on a.organization_id = d.organization_id
          and a.project_id = d.project_id
          and a.created_at >= d.day::timestamp at time zone 'UTC'
          and a.created_at < (d.day + 1)::timestamp at time zone 'UTC'
        union all
        select d.organization_id, d.project_id, a.segment_id, d.marked_at
        from reporting_summary_days d
        join reporting_activity c on c.organization_id = d.organization_id
          and c.project_id = d.project_id and c.kind = 'completion'
          and c.created_at >= d.day::timestamp at time zone 'UTC'
          and c.created_at < (d.day + 1)::timestamp at time zone 'UTC'
        join reporting_analyses a on a.id = c.analysis_id
      ) strings
      group by 1, 2, 3
    `);
  });
}

/**
 * Counts marked strings again until none are left or `signal` fires. The projects take turns, one
 * batch each and the one with the oldest mark first, so a project with a lot waiting does not hold
 * up the rest. Only marks made before the run started bring a project up, so a project that keeps
 * being written to does not keep the run going.
 */
export async function refreshPendingSummary(
  input: {
    signal?: AbortSignal;
    organizationIds?: string[];
    maxStrings?: number;
    analysesPerStep?: number;
    statementTimeoutMs?: number;
    /**
     * Leaves a project with this many marks or more for a later run while a translation or review
     * job is running in it, for up to `MAX_HOLD_MINUTES` after its oldest mark. Never when unset.
     */
    holdMarks?: number;
  } = {},
): Promise<Omit<SummaryRefreshResult, "workspacesQueuedForBuild">> {
  let stringsRefreshed = 0;
  let projectsSkipped = 0;
  await markStringsOfMarkedDays(input.organizationIds);
  await markDeletedTasksStrings(input.organizationIds);
  // A rebuild whose strings are all counted may still have to replace the rows.
  let turn = (
    await db.execute<SummaryProject>(sql`
      select waiting.organization_id as "organizationId", waiting.project_id as "projectId"
      from (
        select organization_id, project_id, marked_at from reporting_summary_strings
        where marked_at < now() ${inOrganizations("organization_id", input.organizationIds)}
        union all
        select organization_id, project_id, rebuilt_at from reporting_summary_projects
        where rebuilding ${inOrganizations("organization_id", input.organizationIds)}
      ) waiting
      left join reporting_summary_projects p on p.project_id = waiting.project_id
      group by 1, 2
      ${
        input.holdMarks === undefined
          ? sql``
          : sql`having not (
              count(*) >= ${input.holdMarks}
              and min(waiting.marked_at) > now() - make_interval(mins => ${MAX_HOLD_MINUTES})
              and not coalesce(bool_or(p.rebuilding), false)
              and exists (
                select 1 from jobs j
                where j.project_id = waiting.project_id and j.status = 'running'
                  and j.kind in ('translation', 'review')
              )
            )`
      }
      -- A project that timed out goes behind the others.
      order by max(p.timed_out_at) nulls first, min(waiting.marked_at)
    `)
  ).rows;
  while (turn.length > 0 && !input.signal?.aborted) {
    const next: SummaryProject[] = [];
    for (const project of turn) {
      if (input.signal?.aborted) break;
      const refresh = await refreshStrings({
        ...project,
        maxStrings: input.maxStrings,
        analysesPerStep: input.analysesPerStep,
        statementTimeoutMs: input.statementTimeoutMs,
      });
      if (refresh.outcome === "refreshed") {
        stringsRefreshed += refresh.strings;
        if (refresh.more) next.push(project);
        continue;
      }
      projectsSkipped += 1;
      if (refresh.outcome === "timed_out")
        await passOver(project, refresh.finishing, input.maxStrings);
    }
    turn = next;
  }
  const [pending] = (
    await db.execute<{ count: number }>(
      sql`select count(*)::integer as count from reporting_summary_strings`,
    )
  ).rows;
  return { stringsRefreshed, projectsSkipped, stringsPending: pending?.count ?? 0 };
}

/**
 * After a refresh timed out, the next run starts with other projects rather than spending its
 * time on this one again. Unless it was finishing a rebuild, which takes no strings, the next
 * refresh of the project takes half as many (down to one).
 */
async function passOver(
  project: SummaryProject,
  finishing: boolean,
  maxStrings = MAX_STRINGS_PER_REFRESH,
) {
  const [state] = (
    await db.execute<{ stringLimit: number | null }>(sql`
      insert into reporting_summary_projects as p
        (organization_id, project_id, string_limit, timed_out_at)
      select organization_id, id, greatest(1, ${maxStrings}::integer / 2), now()
      from projects where id = ${project.projectId}
      on conflict (project_id) do update set timed_out_at = now(),
        string_limit = case when ${finishing} then p.string_limit
          else greatest(1, least(p.string_limit, ${maxStrings}::integer) / 2) end
      returning string_limit as "stringLimit"
    `)
  ).rows;
  logger.warn(
    { ...project, finishing, stringLimit: state?.stringLimit },
    "reporting summary refresh timed out; other projects go first next time",
  );
}

/**
 * Marks the strings that a deleted task left unfinished, which are then counted as abandoned.
 * Tasks are deleted in many places, and with their project's other rows, so nothing marks them
 * at the time. A task whose strings are all finished or abandoned counts the same without it.
 */
async function markDeletedTasksStrings(organizationIds: string[] | undefined) {
  await db.execute(sql`
    insert into reporting_summary_strings (organization_id, project_id, segment_id)
    select distinct a.organization_id, a.project_id, a.segment_id
    from (
      select distinct d.organization_id, d.project_id, d.job_id
      from reporting_daily_by_task d
      -- The first condition is the partial index's.
      where d.arrived_strings > d.arrived_done_strings
        and d.arrived_strings > d.arrived_done_strings + d.abandoned_strings
        and d.job_id is not null
        and not exists (select 1 from jobs j where j.id = d.job_id)
        -- A rebuild counts them anyway.
        and not exists (
          select 1 from reporting_summary_projects p
          where p.project_id = d.project_id and p.rebuilding
        )
        ${inOrganizations("d.organization_id", organizationIds)}
    ) deleted
    join reporting_analyses a on a.organization_id = deleted.organization_id
      and a.job_id = deleted.job_id and a.project_id = deleted.project_id and a.is_current
  `);
}

/**
 * Marks every string of a workspace's projects, or of one project, and keeps the summary rows as
 * they are until all are counted.
 */
async function queueRebuild(organizationId: string, projectId?: string) {
  const ofProject = projectId ? sql`and project_id = ${projectId}` : sql``;
  await db.transaction(async (tx) => {
    // Every string is about to be marked, so days marked until now need not be.
    await tx.execute(sql`
      delete from reporting_summary_queue where organization_id = ${organizationId} ${ofProject}
    `);
    await tx.execute(sql`
      insert into reporting_summary_projects (organization_id, project_id, rebuilding)
      select organization_id, id, true from projects p
      where organization_id = ${organizationId} ${projectId ? sql`and id = ${projectId}` : sql``}
        and exists (
          select 1 from reporting_analyses a
          where a.organization_id = p.organization_id and a.project_id = p.id
        )
      order by id
      on conflict (project_id) do update set rebuilding = true, rebuilt_until = null
    `);
    await tx.execute(sql`
      insert into reporting_summary_strings (organization_id, project_id, segment_id)
      select distinct ${organizationId}::uuid, project_id, segment_id from reporting_analyses
      where organization_id = ${organizationId} and project_id is not null ${ofProject}
    `);
    if (!projectId) {
      await tx.execute(sql`
        update reporting_workspaces set summary_version = ${SUMMARY_VERSION}
        where organization_id = ${organizationId}
      `);
    }
  });
}

/**
 * Starts a rebuild of every workspace whose summary was never built, or was built under another
 * `SUMMARY_VERSION`. A workspace gets its `reporting_workspaces` row the first time Reports
 * records anything for it.
 */
export async function ensureSummaryBuilt(input: { organizationIds?: string[] } = {}) {
  // A workspace with records from before the start was kept per workspace may not have written
  // anything since; the capture task's own list of workspaces finds those it records saves for.
  const unstarted = await db.execute<{ organizationId: string }>(sql`
    select c.organization_id as "organizationId" from reporting_capture_cursors c
    where not exists (
      select 1 from reporting_workspaces w where w.organization_id = c.organization_id
    )
    ${inOrganizations("c.organization_id", input.organizationIds)}
  `);
  for (const { organizationId } of unstarted.rows) await reportingStart(organizationId);
  const workspaces = await db
    .select({ organizationId: schema.reportingWorkspaces.organizationId })
    .from(schema.reportingWorkspaces)
    .where(
      and(
        or(
          isNull(schema.reportingWorkspaces.summaryVersion),
          ne(schema.reportingWorkspaces.summaryVersion, SUMMARY_VERSION),
        ),
        input.organizationIds
          ? inArray(schema.reportingWorkspaces.organizationId, input.organizationIds)
          : undefined,
      ),
    );
  for (const { organizationId } of workspaces) await queueRebuild(organizationId);
  return workspaces.length;
}

/** Starts a rebuild of the projects that changed and were last rebuilt `REBUILD_AFTER_DAYS` ago. */
export async function rebuildDueProjects(input: { organizationIds?: string[] } = {}) {
  const due = await db.execute<SummaryProject>(sql`
    select organization_id as "organizationId", project_id as "projectId"
    from reporting_summary_projects
    where not rebuilding and refreshed_at > rebuilt_at
      and rebuilt_at < now() - make_interval(days => ${REBUILD_AFTER_DAYS})
      ${inOrganizations("organization_id", input.organizationIds)}
    order by rebuilt_at
    limit greatest(0, ${MAX_DUE_REBUILDS}::integer - (
      select count(*)::integer from reporting_summary_projects where rebuilding
    ))
  `);
  for (const { organizationId, projectId } of due.rows) {
    await queueRebuild(organizationId, projectId);
  }
  return due.rows.length;
}

/** Starts the rebuilds that are needed, then counts marked strings, within `signal`'s time. */
export async function refreshReportingSummary(
  input: { signal?: AbortSignal } = {},
): Promise<SummaryRefreshResult> {
  const workspacesQueuedForBuild = await ensureSummaryBuilt();
  await rebuildDueProjects();
  const refreshed = await refreshPendingSummary({
    signal: input.signal,
    holdMarks: MARKS_WORTH_HOLDING,
  });
  return { ...refreshed, workspacesQueuedForBuild };
}
