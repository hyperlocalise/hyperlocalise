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
import {
  type AnyPgColumn,
  check,
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  numeric,
  jsonb,
  index,
  unique,
  uniqueIndex,
  bigserial,
  boolean,
  date,
  primaryKey,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./organizations";
import { projects } from "./projects";
import { jobs } from "./jobs";
import {
  COMPLETION_SOURCES,
  RATE_BASES,
  RATE_PRICINGS,
  TASK_ANALYSIS_STATUSES,
  type CompletionSource,
  type TaskAnalysisStatus,
} from "@/packages/reports/measuring-work/report-units";
import type { MatchBucket } from "@/packages/reports/measuring-work/match-bands";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const organizationId = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });
const projectId = () => text("project_id").references(() => projects.id, { onDelete: "set null" });
/**
 * The task a record belongs to, kept when the task is deleted (no link to `jobs`), as analyses
 * keep theirs: a deleted task's finished work, costs and time stay its own, shown as "Deleted
 * task", rather than becoming work outside any task. Without the link, the database no longer
 * refuses an empty id; `taskIdGiven` keeps that much of the check.
 */
const jobId = () => text("job_id");
/** A task id is null or a real id, never "": a writer that passes one fails as it did with the link. */
const taskIdGiven = (name: string, column: AnyPgColumn) =>
  check(name, sql`${column} is null or ${column} <> ''`);
const amount = (name: string) => numeric(name, { precision: 24, scale: 8 });

/**
 * When Reports started recording for a workspace (it records work from then on, never earlier
 * work), and which version of the daily summary has been built for it.
 */
export const reportingWorkspaces = pgTable("reporting_workspaces", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  summaryVersion: integer("summary_version"),
});
/**
 * @deprecated Unused. Each workspace's Reports start is `reporting_workspaces.started_at`.
 * One Reports start for every workspace, from before each workspace had its own. Kept so
 * existing rows stay; nothing reads or writes it.
 */
export const reportingRollout = pgTable("reporting_rollout", {
  id: integer("id").primaryKey().default(1),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
});
export const reportingRates = pgTable(
  "reporting_rates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    basis: text("basis", { enum: RATE_BASES }).notNull(),
    /** Whether the paid shares go by memory match band or by post-edit band (`RATE_PRICINGS`). */
    pricing: text("pricing", { enum: RATE_PRICINGS }).notNull().default("memory_match"),
    rate: amount("rate").notNull(),
    percentages: jsonb("percentages")
      .$type<Partial<Record<MatchBucket, number>>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** A line taken off its rate card; rates are versioned rows, so removal is a new row. */
    retired: boolean("retired").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("reporting_rates_org").on(t.organizationId)],
);
/** A rate card's own settings; its lines are the `reporting_rates` rows with its name. */
export const reportingRateCards = pgTable(
  "reporting_rate_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    /** The basis a new line on the card starts with; each line can still have its own. */
    defaultBasis: text("default_basis", { enum: RATE_BASES }).notNull().default("word"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reporting_rate_cards_name").on(t.organizationId, t.name)],
);
export const reportingBudgets = pgTable(
  "reporting_budgets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    projectId: projectId(),
    budget: amount("budget").notNull(),
    rateCardName: text("rate_card_name"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reporting_budgets_project").on(t.organizationId, t.projectId)],
);
/** A task's own pricing for one step: a rate card, a time estimate or a fixed fee. */
export const reportingTaskRates = pgTable(
  "reporting_task_rates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    /** Pricing is for a task that exists: it goes with the task when the task is deleted. */
    jobId: text("job_id").references(() => jobs.id, { onDelete: "cascade" }),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    /** The task's rate card: each language is priced by that card's line for it. */
    rateCardName: text("rate_card_name"),
    /** The card's prices are taken as they were at this time, so later edits leave the task. */
    pricedAt: timestamp("priced_at", { withTimezone: true }),
    /**
     * @deprecated Unused. A task is priced by `rateCardName`, a time estimate or a fixed fee.
     * The task's one rate line for every language, before it had a card. Kept so existing rows stay.
     */
    rateId: uuid("rate_id").references(() => reportingRates.id),
    estimatedMinutes: integer("estimated_minutes"),
    overrideUsd: amount("override_usd"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reporting_task_rates_job_step").on(t.organizationId, t.jobId, t.step)],
);
export const reportingAnalyses = pgTable(
  "reporting_analyses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    projectId: projectId(),
    /**
     * The task, kept when the task is deleted: clearing it could make the row identical to a
     * content editor analysis of the same string (no task), which the identity key forbids.
     */
    jobId: text("job_id"),
    step: text("step", { enum: ["translation", "review"] })
      .notNull()
      .default("translation"),
    segmentId: text("segment_id").notNull(),
    sourceRevision: text("source_revision").notNull(),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    words: integer("words"),
    /** Characters of the source text, without and with spaces; null when it could not be read. */
    characters: integer("characters"),
    charactersWithSpaces: integer("characters_with_spaces"),
    billable: boolean("billable").notNull().default(false),
    isCurrent: boolean("is_current").notNull().default(true),
    matchScore: integer("match_score"),
    bucket: text("bucket").$type<MatchBucket>().notNull(),
    algorithmVersion: integer("algorithm_version").notNull().default(1),
    /**
     * @deprecated Unused. Pricing is on `reporting_costs` when work finishes, not on the analysis.
     * The rate when a string arrived. Kept so existing rows stay.
     */
    rateId: uuid("rate_id").references(() => reportingRates.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("reporting_analysis_identity")
      .on(t.organizationId, t.jobId, t.segmentId, t.sourceRevision, t.targetLocale, t.step)
      .nullsNotDistinct(),
    index("reporting_analysis_project").on(t.organizationId, t.projectId, t.createdAt),
    index("reporting_analysis_segment").on(t.organizationId, t.segmentId, t.targetLocale, t.step),
  ],
);
export const reportingActivity = pgTable(
  "reporting_activity",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    projectId: projectId(),
    jobId: jobId(),
    operationKey: text("operation_key").notNull(),
    kind: text("kind", { enum: ["completion", "status", "workflow"] }).notNull(),
    step: text("step").notNull(),
    targetLocale: text("target_locale"),
    analysisId: uuid("analysis_id").references(() => reportingAnalyses.id),
    status: text("status"),
    durationMs: integer("duration_ms"),
    /** The person whose work a completion records; null for automated work. */
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Where a completion's text came from; null when it was not known. */
    source: text("source", { enum: COMPLETION_SOURCES }).$type<CompletionSource>(),
    /** A person finished the string without changing the text they were given; null when unknown. */
    unchanged: boolean("unchanged"),
    /**
     * How close a person's saved text is to the AI, machine or imported text they were given
     * (100 untouched, as `memoryMatchScore` scores), and its band; null when they were given none.
     */
    postEditScore: integer("post_edit_score"),
    postEditBucket: text("post_edit_bucket").$type<MatchBucket>(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reporting_activity_operation").on(t.organizationId, t.operationKey),
    index("reporting_activity_filter").on(t.organizationId, t.projectId, t.createdAt),
    /** A task's finished work by step, for whether its pricing can still change. */
    index("reporting_activity_job_step")
      .on(t.organizationId, t.jobId, t.step)
      .where(sql`${t.kind} = 'completion'`),
    taskIdGiven("reporting_activity_job_id_given", t.jobId),
  ],
);
const summaryMeasure = (name: string) => integer(name).notNull().default(0);
/**
 * Counts in one of four units: words, strings, characters without spaces, characters with spaces.
 * `source` counts each source text once however many languages it goes into; `arrived` is the
 * current version of each string analysed that day; `arrivedDone` the part of `arrived` that has
 * been finished since; `abandoned` the part of `arrived` not finished and held by no open task
 * (its task failed, was cancelled or deleted), which Progress leaves out; `finished` every string
 * finished that day; `finishedByPerson` the part of `finished` a person did.
 */
const summaryMeasures = () => ({
  sourceWords: summaryMeasure("source_words"),
  sourceStrings: summaryMeasure("source_strings"),
  sourceCharacters: summaryMeasure("source_characters"),
  sourceCharactersWithSpaces: summaryMeasure("source_characters_with_spaces"),
  arrivedWords: summaryMeasure("arrived_words"),
  arrivedStrings: summaryMeasure("arrived_strings"),
  arrivedCharacters: summaryMeasure("arrived_characters"),
  arrivedCharactersWithSpaces: summaryMeasure("arrived_characters_with_spaces"),
  /** Arrived strings whose words could not be counted. */
  arrivedUncounted: summaryMeasure("arrived_uncounted"),
  arrivedDoneWords: summaryMeasure("arrived_done_words"),
  arrivedDoneStrings: summaryMeasure("arrived_done_strings"),
  arrivedDoneCharacters: summaryMeasure("arrived_done_characters"),
  arrivedDoneCharactersWithSpaces: summaryMeasure("arrived_done_characters_with_spaces"),
  abandonedWords: summaryMeasure("abandoned_words"),
  abandonedStrings: summaryMeasure("abandoned_strings"),
  abandonedCharacters: summaryMeasure("abandoned_characters"),
  abandonedCharactersWithSpaces: summaryMeasure("abandoned_characters_with_spaces"),
  finishedWords: summaryMeasure("finished_words"),
  finishedStrings: summaryMeasure("finished_strings"),
  finishedCharacters: summaryMeasure("finished_characters"),
  finishedCharactersWithSpaces: summaryMeasure("finished_characters_with_spaces"),
  finishedByPersonWords: summaryMeasure("finished_by_person_words"),
  finishedByPersonStrings: summaryMeasure("finished_by_person_strings"),
  finishedByPersonCharacters: summaryMeasure("finished_by_person_characters"),
  finishedByPersonCharactersWithSpaces: summaryMeasure("finished_by_person_characters_with_spaces"),
  /** The part of `finished` a person finished without changing the text they were given. */
  finishedUnchangedWords: summaryMeasure("finished_unchanged_words"),
  finishedUnchangedStrings: summaryMeasure("finished_unchanged_strings"),
  finishedUnchangedCharacters: summaryMeasure("finished_unchanged_characters"),
  finishedUnchangedCharactersWithSpaces: summaryMeasure(
    "finished_unchanged_characters_with_spaces",
  ),
});
/**
 * Where a finished string's text came from (`SUMMARY_SOURCES`), or "" on a row that only holds
 * arrivals: a key column, so a report can split finished work by source and the rest sum over it.
 */
const summarySource = () => text("source").notNull().default("");
/**
 * Reports' daily summary, worked out from `reporting_analyses` and `reporting_activity` so the
 * Reports page never joins those two large tables while it is read. One set of rows per workspace,
 * project and UTC day, changed by what each changed string adds and takes away
 * (`refreshStrings`). There is no unique key, so the foreign-key actions below, which mirror the
 * raw tables, can never fail.
 */
export const reportingDailyByTask = pgTable(
  "reporting_daily_by_task",
  {
    organizationId: organizationId(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** The analysis's task, kept like `reporting_analyses.job_id` when the task is deleted. */
    jobId: text("job_id"),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    bucket: text("bucket").$type<MatchBucket>().notNull(),
    source: summarySource(),
    /** The analysis was marked billable: work a person is paid for. */
    payable: boolean("payable").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    ...summaryMeasures(),
  },
  (t) => [
    index("reporting_daily_by_task_project").on(t.organizationId, t.projectId, t.day),
    index("reporting_daily_by_task_job").on(t.organizationId, t.jobId),
    index("reporting_daily_by_task_open")
      .on(t.organizationId, t.projectId, t.jobId)
      .where(sql`${t.arrivedStrings} > ${t.arrivedDoneStrings}`),
  ],
);
/**
 * `reporting_daily_by_task` without the task, source language and payable split, and with each
 * string counted once per text, language and step however many tasks hold it: its earliest
 * current analysis, done if any task finished it. So a project's rows are not the sum of its
 * tasks' rows where tasks overlap, and a project's source counts each text once across tasks.
 */
export const reportingDailyByProject = pgTable(
  "reporting_daily_by_project",
  {
    organizationId: organizationId(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    targetLocale: text("target_locale").notNull(),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    bucket: text("bucket").$type<MatchBucket>().notNull(),
    source: summarySource(),
    day: date("day", { mode: "string" }).notNull(),
    ...summaryMeasures(),
  },
  (t) => [index("reporting_daily_by_project_project").on(t.organizationId, t.projectId, t.day)],
);
/**
 * People's finished work by day: `reporting_daily_by_task`'s finished rows for strings a person
 * finished, split by who (`actor_user_id`) and by post-edit band, for the Contributors report. The
 * person's id is kept without a link to `users`, so the rows never fail a delete; a deleted
 * member's rows go at the next rebuild of their days, as their completions lose the person.
 */
export const reportingDailyByPerson = pgTable(
  "reporting_daily_by_person",
  {
    organizationId: organizationId(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    jobId: text("job_id"),
    actorUserId: uuid("actor_user_id").notNull(),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    bucket: text("bucket").$type<MatchBucket>().notNull(),
    /** The post-edit band, or "" when the person was given no text to edit. */
    postEditBucket: text("post_edit_bucket").notNull().default(""),
    source: summarySource(),
    day: date("day", { mode: "string" }).notNull(),
    finishedWords: summaryMeasure("finished_words"),
    finishedStrings: summaryMeasure("finished_strings"),
    finishedCharacters: summaryMeasure("finished_characters"),
    finishedCharactersWithSpaces: summaryMeasure("finished_characters_with_spaces"),
    finishedUnchangedWords: summaryMeasure("finished_unchanged_words"),
    finishedUnchangedStrings: summaryMeasure("finished_unchanged_strings"),
    finishedUnchangedCharacters: summaryMeasure("finished_unchanged_characters"),
    finishedUnchangedCharactersWithSpaces: summaryMeasure(
      "finished_unchanged_characters_with_spaces",
    ),
  },
  (t) => [
    index("reporting_daily_by_person_project").on(t.organizationId, t.projectId, t.day),
    index("reporting_daily_by_person_actor").on(t.organizationId, t.actorUserId, t.day),
    index("reporting_daily_by_person_job").on(t.organizationId, t.jobId),
  ],
);
/**
 * The strings each project holds now, by language, step and match band: the daily rows'
 * arrivals summed over every day, so a whole project can be estimated without reading its days.
 * Rewritten by the scheduled run only, once per project per run, from each string's newest
 * current analysis, with that analysis's own source language.
 */
export const reportingCurrentByProject = pgTable(
  "reporting_current_by_project",
  {
    organizationId: organizationId(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    bucket: text("bucket").$type<MatchBucket>().notNull(),
    arrivedWords: summaryMeasure("arrived_words"),
    arrivedStrings: summaryMeasure("arrived_strings"),
    arrivedCharacters: summaryMeasure("arrived_characters"),
    arrivedCharactersWithSpaces: summaryMeasure("arrived_characters_with_spaces"),
    arrivedUncounted: summaryMeasure("arrived_uncounted"),
    arrivedDoneWords: summaryMeasure("arrived_done_words"),
    arrivedDoneStrings: summaryMeasure("arrived_done_strings"),
    arrivedDoneCharacters: summaryMeasure("arrived_done_characters"),
    arrivedDoneCharactersWithSpaces: summaryMeasure("arrived_done_characters_with_spaces"),
  },
  (t) => [index("reporting_current_by_project_project").on(t.organizationId, t.projectId)],
);
/**
 * The state of a task for people's analysis, per step: its strings are recorded for Reports in
 * the background when the task is created, and this is pending until that is done or has failed,
 * so the task's Report tab can say which rather than guess. Deleted with the task.
 */
export const reportingTaskAnalyses = pgTable(
  "reporting_task_analyses",
  {
    organizationId: organizationId(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    status: text("status", { enum: TASK_ANALYSIS_STATUSES }).$type<TaskAnalysisStatus>().notNull(),
    /** Some strings were recorded without a match band, so the task's quote is not exact. */
    incomplete: boolean("incomplete").notNull().default(false),
    /** The task's strings in each language, once a language has been recorded. */
    strings: integer("strings"),
    /** Why the last attempt failed, when one did. */
    error: text("error"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.jobId, t.step] })],
);
/**
 * How the daily summary counts one analysis at the moment. A refresh works out how a changed
 * string counts now, takes away what is stored here and adds the new, so it never reads the
 * strings that did not change. The rows of a project, added up, are its summary rows.
 */
export const reportingCountedAnalyses = pgTable("reporting_counted_analyses", {
  analysisId: uuid("analysis_id")
    .primaryKey()
    .references(() => reportingAnalyses.id, { onDelete: "cascade" }),
  payable: boolean("payable").notNull(),
  /** The analysis is current, so it counts as arrived in its task. */
  arrived: boolean("arrived").notNull(),
  /** It carries the text's source counts for its task. */
  representative: boolean("representative").notNull(),
  done: boolean("done").notNull(),
  abandoned: boolean("abandoned").notNull(),
  /** It is the one the project counts the string on, however many tasks hold it. */
  projectArrived: boolean("project_arrived").notNull(),
  projectRepresentative: boolean("project_representative").notNull(),
  projectDone: boolean("project_done").notNull(),
  projectAbandoned: boolean("project_abandoned").notNull(),
  /** It is the string's newest, which the project's current strings count. */
  newest: boolean("newest").notNull(),
  /** The day it was finished, and how; null until it is. */
  finishedDay: date("finished_day", { mode: "string" }),
  finishedBy: uuid("finished_by"),
  finishedSource: text("finished_source"),
  finishedUnchanged: boolean("finished_unchanged"),
  finishedPostEditBucket: text("finished_post_edit_bucket"),
});

/**
 * Strings whose summary counts must be worked out again. Rows are only ever added by writers and
 * removed by the refresh that counts them, so writers never wait for each other or for a refresh;
 * a string can be in it more than once.
 */
export const reportingSummaryStrings = pgTable(
  "reporting_summary_strings",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    organizationId: organizationId(),
    projectId: text("project_id").notNull(),
    segmentId: text("segment_id").notNull(),
    markedAt: timestamp("marked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reporting_summary_strings_project").on(t.organizationId, t.projectId, t.segmentId),
  ],
);

/** How each project's summary is being kept, for `refreshPendingSummary`. */
export const reportingSummaryProjects = pgTable(
  "reporting_summary_projects",
  {
    projectId: text("project_id")
      .primaryKey()
      .references(() => projects.id, { onDelete: "cascade" }),
    organizationId: organizationId(),
    /**
     * Every string is being counted from the start. The summary rows keep their last numbers
     * until the last string is counted, and are then replaced in one go.
     */
    rebuilding: boolean("rebuilding").notNull().default(false),
    /**
     * How far a rebuild has added up its new rows: the counts of every analysis made until then
     * are in `reporting_summary_rebuilt_rows`. Null before the first step, `infinity` after the
     * last.
     */
    rebuiltUntil: timestamp("rebuilt_until", { withTimezone: true, mode: "string" }),
    /** When every string was last counted from the start. */
    rebuiltAt: timestamp("rebuilt_at", { withTimezone: true }).notNull().defaultNow(),
    /** When strings were last counted: a project unchanged since `rebuiltAt` needs no rebuild. */
    refreshedAt: timestamp("refreshed_at", { withTimezone: true }).notNull().defaultNow(),
    /** Fewer strings to take at once, set when a refresh timed out and doubled as they succeed. */
    stringLimit: integer("string_limit"),
    /** Set when a refresh timed out, so the next run starts with other projects. */
    timedOutAt: timestamp("timed_out_at", { withTimezone: true }),
  },
  (t) => [
    index("reporting_summary_projects_organization").on(t.organizationId),
    index("reporting_summary_projects_rebuilt").on(t.rebuiltAt),
  ],
);

/**
 * What a rebuild has added up so far, kept so that a run that is cut off loses only its last step.
 * A row holds counts to add to one row of `summaryTable`, by column; several can be for the same
 * one. They are summed into the summary tables, and removed, when the rebuild ends.
 */
export const reportingSummaryRebuiltRows = pgTable(
  "reporting_summary_rebuilt_rows",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    summaryTable: text("summary_table").notNull(),
    counts: jsonb("counts").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [index("reporting_summary_rebuilt_rows_table").on(t.projectId, t.summaryTable)],
);

/**
 * @deprecated Days marked by a version of the app from before strings were marked. Each run turns
 * them into `reporting_summary_strings`; nothing writes them any more.
 */
export const reportingSummaryQueue = pgTable(
  "reporting_summary_queue",
  {
    organizationId: organizationId(),
    projectId: text("project_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    generation: integer("generation").notNull().default(1),
    markedAt: timestamp("marked_at", { withTimezone: true }).notNull().defaultNow(),
    /**
     * Set when a refresh of the project's marked days timed out: the most days the next refresh
     * of the project takes at once, half the days that timed out. The smallest over the
     * project's marks applies, and it goes with the marks once their days are refreshed.
     */
    dayLimit: integer("day_limit"),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.projectId, t.day] }),
    index("reporting_summary_queue_marked").on(t.markedAt),
  ],
);
/** Where the scheduled reporting capture got to in each organization's activity events. */
export const reportingCaptureCursors = pgTable("reporting_capture_cursors", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  lastEventCreatedAt: timestamp("last_event_created_at", { withTimezone: true }).notNull(),
  lastEventId: uuid("last_event_id").notNull(),
  /** When the task first gave the workspace a position; nothing earlier is recorded. */
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const reportingTimeEntries = pgTable(
  "reporting_time_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    projectId: projectId(),
    jobId: jobId(),
    contributorId: uuid("contributor_id")
      .notNull()
      .references(() => users.id),
    step: text("step", { enum: ["translation", "review"] }).notNull(),
    targetLocale: text("target_locale").notNull(),
    workDate: timestamp("work_date", { withTimezone: true }).notNull(),
    minutes: integer("minutes").notNull(),
    note: text("note"),
    rateId: uuid("rate_id").references(() => reportingRates.id),
    voided: boolean("voided").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("reporting_time_filter").on(t.organizationId, t.projectId, t.workDate),
    taskIdGiven("reporting_time_job_id_given", t.jobId),
  ],
);
export const reportingCosts = pgTable(
  "reporting_costs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    projectId: projectId(),
    jobId: jobId(),
    operationKey: text("operation_key").notNull(),
    /** Only old rows are `ai` or `expense`: nothing writes or sums them now. */
    kind: text("kind", { enum: ["human", "ai", "expense"] }).notNull(),
    step: text("step").notNull(),
    targetLocale: text("target_locale"),
    amountUsd: amount("amount_usd"),
    basis: text("basis", {
      enum: ["rate", "reported", "estimated", "unpriced", "manual"],
    }).notNull(),
    rateId: uuid("rate_id").references(() => reportingRates.id),
    timeEntryId: uuid("time_entry_id").references(() => reportingTimeEntries.id),
    provider: text("provider"),
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    tokenCategories: jsonb("token_categories").$type<Record<string, number>>(),
    pricingVersion: text("pricing_version"),
    note: text("note"),
    voided: boolean("voided").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reporting_cost_operation").on(t.organizationId, t.operationKey),
    index("reporting_cost_filter").on(t.organizationId, t.projectId, t.createdAt),
    /** A task's costs, for whether its pricing can still change. */
    index("reporting_cost_job").on(t.organizationId, t.jobId),
    taskIdGiven("reporting_cost_job_id_given", t.jobId),
  ],
);
export const reportingAudit = pgTable("reporting_audit", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: organizationId(),
  actorId: uuid("actor_id")
    .notNull()
    .references(() => users.id),
  resourceId: text("resource_id").notNull(),
  action: text("action").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: createdAt(),
});

/**
 * A report a person gets by email every day, week or month. go-svc saves these and works out the
 * dates (`reporting-emails.go`); the `report-emails` cron builds and sends the emails. Each is
 * read with its owner's own access at the time it is sent.
 */
export const reportingEmails = pgTable(
  "reporting_emails",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: organizationId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The Reports page's tab. */
    report: text("report").notNull(),
    /** The page's filters, as the query string of its address, without the dates. */
    view: text("view").notNull().default(""),
    frequency: text("frequency", { enum: ["daily", "weekly", "monthly"] }).notNull(),
    /** The day a weekly email comes, 1 (Monday) to 7 (Sunday); null for the others. */
    weekday: integer("weekday"),
    timeZone: text("time_zone").notNull(),
    /** When the next email is due. Its UTC day is the day after the last one it covers. */
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull(),
    /** Not before this: `nextRunAt`, or later while it is being sent or after a failure. */
    tryAfter: timestamp("try_after", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    /** Why the last email that was due was not sent; null once one is sent again. */
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reporting_emails_view").on(t.organizationId, t.userId, t.report, t.view),
    index("reporting_emails_due").on(t.tryAfter),
  ],
);
