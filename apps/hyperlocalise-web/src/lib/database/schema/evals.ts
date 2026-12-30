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
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import { projectTranslationOriginEnum } from "./enums";
import { organizations, users } from "./organizations";
import { projects } from "./projects";

/**
 * Evals compare two versions, each a model with its prompt settings, on a project's own approved
 * translations. go-svc writes test sets, versions, runs and people's choices. The eval Lambda
 * fills in the rest. See docs/adr/2026-12-25-eval-service-design.md.
 */
export const evalTestSets = pgTable(
  "eval_test_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    stringCount: integer("string_count").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_eval_test_sets_org").on(table.organizationId, table.createdAt)],
);

/**
 * A test set's strings, copied when the set is made: later edits in the project don't change it,
 * so runs on the same set can be compared.
 */
export const evalTestStrings = pgTable(
  "eval_test_strings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    testSetId: uuid("test_set_id")
      .notNull()
      .references(() => evalTestSets.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    key: text("key").notNull(),
    // The source file's extension (`.json`), so answers are checked like the format's strings.
    sourceExtension: text("source_extension").notNull(),
    sourceText: text("source_text").notNull(),
    // What the memory lookup compares entries with, so that the test's own answers are left out.
    normalizedSourceText: text("normalized_source_text").notNull(),
    // The translation a person approved.
    referenceText: text("reference_text").notNull(),
    // Who wrote that translation, as project_translations.origin had it. Null in older sets.
    referenceOrigin: projectTranslationOriginEnum("reference_origin"),
  },
  (table) => [unique("eval_test_strings_set_ordinal").on(table.testSetId, table.ordinal)],
);

/** A model with its prompt settings. A version never changes; a new idea is a new version. */
export const evalVersions = pgTable(
  "eval_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // As the AI Gateway names it: `provider/model`.
    model: text("model").notNull(),
    // Replaces the first part of the file translation prompt. Null keeps production's.
    basePrompt: text("base_prompt"),
    // Added to the prompt as the job's own instructions are.
    instructions: text("instructions").notNull().default(""),
    // How many similar approved translations go with each string.
    exampleCount: integer("example_count").notNull().default(0),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_eval_versions_org").on(table.organizationId, table.createdAt),
    check("eval_versions_example_count", sql`${table.exampleCount} between 0 and 10`),
  ],
);

/** Runs of the same two versions in several languages of a project, started together. */
export const evalBatches = pgTable(
  "eval_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Languages that people chose, but with too few approved translations for a run.
    skippedLocales: text("skipped_locales")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_eval_batches_org").on(table.organizationId)],
);

/** One comparison of a candidate version with a baseline, on one test set. */
export const evalRuns = pgTable(
  "eval_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    testSetId: uuid("test_set_id")
      .notNull()
      .references(() => evalTestSets.id, { onDelete: "cascade" }),
    baselineVersionId: uuid("baseline_version_id")
      .notNull()
      .references(() => evalVersions.id, { onDelete: "cascade" }),
    candidateVersionId: uuid("candidate_version_id")
      .notNull()
      .references(() => evalVersions.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id").references(() => evalBatches.id, { onDelete: "set null" }),
    judgeModel: text("judge_model").notNull(),
    // preparing → running → done | failed | cancelled
    status: text("status")
      .$type<"preparing" | "running" | "done" | "failed" | "cancelled">()
      .notNull()
      .default("preparing"),
    // Why the run failed, or why it ended with strings missing.
    failureCode: text("failure_code"),
    // Every call to a model counts, also one that fails. The run stops asking at the limit.
    callLimit: integer("call_limit").notNull(),
    callsUsed: integer("calls_used").notNull().default(0),
    // The project's part of the prompt, read once so that both versions get the same
    // (evals.RunContext in Go).
    context: jsonb("context")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // A fingerprint of production's prompt text when the run started.
    promptVersion: text("prompt_version").notNull().default(""),
    chunksTotal: integer("chunks_total").notNull().default(0),
    chunksSettled: integer("chunks_settled").notNull().default(0),
    // The result (evals.Summary in Go). Null until the run is done.
    summary: jsonb("summary").$type<Record<string, unknown>>(),
    lastProgressAt: timestamp("last_progress_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Null while the run waits for its turn, because the workspace has enough of them at work.
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_eval_runs_batch").on(table.batchId),
    index("idx_eval_runs_org").on(table.organizationId, table.createdAt),
    // The sweeper looks for runs that are still working.
    index("idx_eval_runs_working")
      .on(table.lastProgressAt)
      .where(sql`${table.status} in ('preparing', 'running')`),
    check(
      "eval_runs_status_check",
      sql`${table.status} in ('preparing', 'running', 'done', 'failed', 'cancelled')`,
    ),
  ],
);

/** A few of a run's strings, translated by both versions and judged by one Lambda invocation. */
export const evalChunks = pgTable(
  "eval_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => evalRuns.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    status: text("status").$type<"queued" | "done">().notNull().default("queued"),
    // Model calls, tokens and time of each version and the judge (evals.ChunkUsage in Go).
    usage: jsonb("usage")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // When the chunk's message was last sent, or its work last started. The sweeper sends a
    // chunk again when neither has happened for longer than the queue's retries take.
    activeAt: timestamp("active_at", { withTimezone: true }),
  },
  (table) => [
    unique("eval_chunks_run_ordinal").on(table.runId, table.ordinal),
    check("eval_chunks_status_check", sql`${table.status} in ('queued', 'done')`),
  ],
);

/** What both versions made of one test string, and which one won. */
export const evalResults = pgTable(
  "eval_results",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => evalRuns.id, { onDelete: "cascade" }),
    testStringId: uuid("test_string_id")
      .notNull()
      .references(() => evalTestStrings.id, { onDelete: "cascade" }),
    chunkId: uuid("chunk_id")
      .notNull()
      .references(() => evalChunks.id, { onDelete: "cascade" }),
    // Each version's answer (evals.Answer in Go). Null until it has one.
    baseline: jsonb("baseline").$type<Record<string, unknown>>(),
    candidate: jsonb("candidate").$type<Record<string, unknown>>(),
    // The judge's pick with the baseline shown first, then with the candidate shown first.
    judgeBaselineFirst: text("judge_baseline_first"),
    judgeCandidateFirst: text("judge_candidate_first"),
    // Null until decided, and for a string that could not be compared.
    winner: text("winner").$type<"baseline" | "candidate" | "tie">(),
    // checks: only one version passed the fixed checks. identical: both gave the same text.
    decidedBy: text("decided_by").$type<"checks" | "identical" | "judge">(),
    // What the judge found wrong with the losing translation, and in one sentence why.
    problem: text("problem").$type<
      "meaning" | "terminology" | "style" | "fluency" | "formatting"
    >(),
    reason: text("reason"),
    // Why the string could not be compared.
    failureCode: text("failure_code"),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.testStringId] }),
    index("idx_eval_results_chunk").on(table.chunkId),
    index("idx_eval_results_test_string").on(table.testStringId),
    check(
      "eval_results_winner_check",
      sql`${table.winner} is null or ${table.winner} in ('baseline', 'candidate', 'tie')`,
    ),
  ],
);

/** A person's own pick for a pair, made without seeing which version wrote which text. */
export const evalHumanChoices = pgTable(
  "eval_human_choices",
  {
    runId: uuid("run_id").notNull(),
    testStringId: uuid("test_string_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    choice: text("choice").$type<"baseline" | "candidate" | "tie">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.testStringId, table.userId] }),
    foreignKey({
      name: "eval_human_choices_result_fk",
      columns: [table.runId, table.testStringId],
      foreignColumns: [evalResults.runId, evalResults.testStringId],
    }).onDelete("cascade"),
    check(
      "eval_human_choices_choice_check",
      sql`${table.choice} in ('baseline', 'candidate', 'tie')`,
    ),
  ],
);
