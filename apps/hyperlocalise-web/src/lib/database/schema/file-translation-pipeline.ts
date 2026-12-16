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
 * The state of a file translation job that runs on the queued chunk pipeline: the workflow
 * starts it and finishes it, and the file-translation-chunk Lambda translates its chunks. The
 * workflow keeps only this row's ID; every count it decides on is read here. See
 * the "Architecture: file translation at scale" document in Linear.
 */
export const fileTranslationRuns = pgTable(
  "file_translation_runs",
  {
    jobId: text("job_id")
      .primaryKey()
      .references(() => jobs.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull(),
    // The workflow run that owns the job. Every write checks it, so a retried or cancelled
    // job's late messages change nothing.
    workflowRunId: text("workflow_run_id").notNull(),
    // translating → reviewing → finalizing → done | failed | cancelled
    status: text("status")
      .$type<"translating" | "reviewing" | "finalizing" | "done" | "failed" | "cancelled">()
      .notNull()
      .default("translating"),
    // 1 for the first answers; 2 for the answers sent back once with glossary or placeholder
    // feedback. Round 2 is final.
    round: integer("round").notNull().default(1),
    // The model every chunk uses, as the AI Gateway names it.
    model: text("model").notNull(),
    sourceLocale: text("source_locale").notNull(),
    // The source file's extension (`.json`), so answers are checked like the format's strings.
    sourceExtension: text("source_extension").notNull(),
    // Chunks sent to the queue at once for this job.
    window: integer("window").notNull(),
    // The workflow's webhook: the chunk that settles the last chunk of a round calls it.
    resumeUrl: text("resume_url"),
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "file_translation_runs_status_check",
      sql`${table.status} in ('translating', 'reviewing', 'finalizing', 'done', 'failed', 'cancelled')`,
    ),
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
  | "translated"
  | "accepted"
  | "review"
  | "held"
  | "invalid"
  | "failed";

/**
 * One string in one locale of a pipeline job, with the one outcome it ends with. Statuses only
 * move forward, so a repeated delivery or a retried step never changes a settled string.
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
    // A project translation the job keeps even if it breaks a custom placeholder.
    projectApproved: boolean("project_approved").notNull().default(false),
    // Rounds this string was sent to the model in.
    attempts: integer("attempts").notNull().default(0),
    // The answer broke a glossary term in round 1.
    glossaryRetried: boolean("glossary_retried").notNull().default(false),
    chunkId: uuid("chunk_id"),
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
    check(
      "file_translation_segments_status_check",
      sql`${table.status} in ('pending', 'prefilled', 'translated', 'accepted', 'review', 'held', 'invalid', 'failed')`,
    ),
  ],
);

/**
 * Up to 40 strings of one locale, translated by one Lambda invocation. The system prompt holds
 * only the chunk's own glossary terms and memory matches.
 */
export const fileTranslationChunks = pgTable(
  "file_translation_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    round: integer("round").notNull(),
    // queued → sent → done | failed
    status: text("status").$type<"queued" | "sent" | "done" | "failed">().notNull(),
    // The chunk's position in its round, so chunks are sent in file order.
    ordinal: integer("ordinal").notNull(),
    segmentCount: integer("segment_count").notNull(),
    systemPrompt: text("system_prompt").notNull(),
    translatedCount: integer("translated_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_file_translation_chunks_job_status").on(table.jobId, table.status, table.ordinal),
    check(
      "file_translation_chunks_status_check",
      sql`${table.status} in ('queued', 'sent', 'done', 'failed')`,
    ),
  ],
);
