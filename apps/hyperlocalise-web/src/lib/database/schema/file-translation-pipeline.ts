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
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import { jobs } from "./jobs";

/**
 * The state of a file translation job on the queued pipeline. Go Lambdas do the work: prepare
 * fills this row and plans the chunks, translate settles each chunk, and finish saves the
 * results and completes the job. See the "Architecture: file translation at scale" document in
 * Linear.
 */
export const fileTranslationRuns = pgTable(
  "file_translation_runs",
  {
    jobId: text("job_id")
      .primaryKey()
      .references(() => jobs.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull(),
    // The run that owns the job, the same ID as jobs.workflow_run_id. Every write checks it,
    // so a retried or cancelled job's late messages change nothing.
    workflowRunId: text("workflow_run_id").notNull(),
    // preparing → translating → finishing → done | failed | cancelled
    status: text("status")
      .$type<"preparing" | "translating" | "finishing" | "done" | "failed" | "cancelled">()
      .notNull()
      .default("preparing"),
    // The model every chunk uses, as the AI Gateway names it.
    model: text("model").notNull(),
    sourceLocale: text("source_locale").notNull(),
    // The source file's extension (`.json`), so answers are checked like the format's strings.
    sourceExtension: text("source_extension").notNull(),
    // A string that still breaks a glossary term after one retry is held for people instead of
    // sent for review.
    strictTerminology: boolean("strict_terminology").notNull().default(false),
    // What prepare worked out from the job and the project, for finish to save and build the
    // files with (pipeline.RunPlan in Go).
    plan: jsonb("plan")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    stringCount: integer("string_count").notNull().default(0),
    localeCount: integer("locale_count").notNull().default(0),
    chunksTotal: integer("chunks_total").notNull().default(0),
    chunksSettled: integer("chunks_settled").notNull().default(0),
    chunksFailed: integer("chunks_failed").notNull().default(0),
    // A locale reports progress each time its translated count crosses a multiple of this, so a
    // job writes about 300 progress events however large it is.
    progressStep: integer("progress_step").notNull().default(1),
    // The last translated count reported per locale.
    progressReported: jsonb("progress_reported")
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    lastProgressAt: timestamp("last_progress_at", { withTimezone: true }).notNull().defaultNow(),
    // Set in the same transaction as the job's last settled chunk, then the finish message is
    // sent. The sweeper sends it again for a run still waiting a few minutes later.
    finishRequestedAt: timestamp("finish_requested_at", { withTimezone: true }),
    // When the run first moved to finishing. A run still finishing hours later is failed.
    finishStartedAt: timestamp("finish_started_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "file_translation_runs_status_check",
      sql`${table.status} in ('preparing', 'translating', 'finishing', 'done', 'failed', 'cancelled')`,
    ),
    // The sweeper looks for runs that are still working.
    index("idx_file_translation_runs_status").on(table.status, table.lastProgressAt),
  ],
);

/** A file translation job's source strings, stored once for every locale. */
export const fileTranslationStrings = pgTable(
  "file_translation_strings",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    // The string's position in the file.
    ordinal: integer("ordinal").notNull(),
    sourceText: text("source_text").notNull(),
  },
  (table) => [primaryKey({ columns: [table.jobId, table.key] })],
);

export type FileTranslationSegmentStatus =
  | "pending"
  | "prefilled"
  | "accepted"
  | "review"
  | "held"
  | "failed";

/**
 * One string in one locale of a pipeline job, with the one outcome it ends with. Statuses only
 * move forward, so a repeated delivery or a retried step never changes a settled string. A string
 * that was already translated in the project has no row: the job leaves it alone, and the finished
 * file takes its text from the project.
 */
export const fileTranslationSegments = pgTable(
  "file_translation_segments",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    key: text("key").notNull(),
    status: text("status").$type<FileTranslationSegmentStatus>().notNull(),
    // Where a settled string's text came from.
    origin: text("origin").$type<"memory" | "project" | "copy" | "model" | "source">(),
    text: text("text"),
    // The memory match's score, when the memory filled it.
    tmScore: integer("tm_score"),
    approved: boolean("approved").notNull().default(false),
    locked: boolean("locked").notNull().default(false),
    // Only on jobs planned when project translations were still copied here. Not written any more.
    projectApproved: boolean("project_approved").notNull().default(false),
    // Times this string was sent to the model.
    attempts: integer("attempts").notNull().default(0),
    // The first answer broke a glossary term, so it was sent back once with feedback.
    glossaryRetried: boolean("glossary_retried").notNull().default(false),
    // Why the string has no usable answer, as the Go worker names it (translator.FailureCode and
    // joblifecycle's causes). A pending string keeps its last model error here.
    failureCode: text("failure_code"),
    chunkId: uuid("chunk_id"),
    // Whether the project took this string while the job was still translating. Null when it was not
    // offered yet. The finish step leaves out the strings that are already saved, and offers the
    // others.
    projectSaved: boolean("project_saved"),
    // The similar translations the model saw with this string (promptctx.TranslationExample in
    // Go), closest first. Null when it saw none, or on jobs from before this column.
    examples: jsonb("examples").$type<Array<{ source: string; target: string; score?: number }>>(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.jobId, table.locale, table.key] }),
    index("idx_file_translation_segments_job_locale_status").on(
      table.jobId,
      table.locale,
      table.status,
    ),
    index("idx_file_translation_segments_chunk").on(table.chunkId),
    // Finished strings to save while the job is translating.
    index("idx_file_translation_segments_unsaved")
      .on(table.jobId, table.locale)
      .where(
        sql`${table.projectSaved} is null and ${table.status} in ('prefilled', 'accepted', 'review')`,
      ),
    check(
      "file_translation_segments_status_check",
      sql`${table.status} in ('pending', 'prefilled', 'accepted', 'review', 'held', 'failed')`,
    ),
  ],
);

/**
 * Up to 40 strings of one locale, translated by one Lambda invocation. The prompt holds only the
 * chunk's own glossary terms.
 */
export const fileTranslationChunks = pgTable(
  "file_translation_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    // queued → done | failed
    status: text("status").$type<"queued" | "done" | "failed">().notNull(),
    // The chunk's position in the job, so chunks are sent in file order.
    ordinal: integer("ordinal").notNull(),
    segmentCount: integer("segment_count").notNull(),
    // What the chunk's system prompt is built from (promptctx.ChunkPrompt in Go): its context
    // and glossary terms, the job's instructions and the custom placeholder patterns. Answers
    // are checked against the same terms and patterns.
    promptInput: jsonb("prompt_input").$type<Record<string, unknown>>().notNull(),
    // Feedback for the strings sent back to the model once, added to their prompt.
    retryFeedback: jsonb("retry_feedback")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    translatedCount: integer("translated_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    // When the chunk's message was sent. A queued chunk never sent is sent by the sweeper.
    sentAt: timestamp("sent_at", { withTimezone: true }),
    // When a Lambda last picked the chunk up. A queued chunk last picked up longer ago than the
    // queue's retries take has lost its message, and the sweeper sends it again.
    receivedAt: timestamp("received_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_file_translation_chunks_job_status").on(table.jobId, table.status, table.ordinal),
    check(
      "file_translation_chunks_status_check",
      sql`${table.status} in ('queued', 'done', 'failed')`,
    ),
  ],
);
