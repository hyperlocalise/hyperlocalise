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
import { check, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import { jobs } from "./jobs";

/** A text's best memory match: the text, its score, and the normalized entry text it matched. */
export type MemoryMatchCheckpointMatch = [text: string, score: number, normalizedText: string];

/**
 * One part of a file job language's memory matching, kept between the workflow steps that match
 * a large job in parts, so a retried step redoes only its own part. The language's last step reads
 * every part and deletes them; the rest go with the job.
 */
export const memoryMatchCheckpoints = pgTable(
  "memory_match_checkpoints",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    targetLocale: text("target_locale").notNull(),
    // The part's position, from 0, of `chunkCount` parts.
    chunk: integer("chunk").notNull(),
    chunkCount: integer("chunk_count").notNull(),
    // `matched`, or `unavailable` when the memory could not be matched for this part.
    status: text("status").$type<"matched" | "unavailable">().notNull(),
    // Texts with a match (score above 0); every other text of the part scored 0.
    matches: jsonb("matches").$type<MemoryMatchCheckpointMatch[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.jobId, table.targetLocale, table.chunk] }),
    check(
      "memory_match_checkpoints_status_check",
      sql`${table.status} in ('matched', 'unavailable')`,
    ),
  ],
);
