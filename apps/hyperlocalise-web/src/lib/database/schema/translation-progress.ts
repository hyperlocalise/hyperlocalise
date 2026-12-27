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
  bigint,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { projects } from "./projects";

/**
 * How many strings and words of a file are there, translated and approved, so that project and file
 * progress add up a few rows instead of reading every translation. Only go-svc writes and reads it
 * (`translation-progress-counts.go`), and it may be out of date: `translationProgressMarks` names
 * the files and languages to count again.
 */
export const translationProgressCounts = pgTable(
  "translation_progress_counts",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    branchName: text("branch_name").notNull(),
    /** Null for strings without a file. No foreign key: a deleted file's rows go at the next count. */
    fileId: uuid("file_id"),
    /** Empty on a row that counts source strings. */
    targetLocale: text("target_locale").notNull(),
    /** Set on a row that counts the plural forms only some languages use, such as `few`. */
    pluralCategory: text("plural_category").notNull(),
    /** Source strings and their words. 0 on a language's row. */
    phrases: integer("phrases").notNull(),
    words: integer("words").notNull(),
    translatedPhrases: integer("translated_phrases").notNull(),
    translatedWords: integer("translated_words").notNull(),
    approvedPhrases: integer("approved_phrases").notNull(),
    approvedWords: integer("approved_words").notNull(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
  },
  (table) => [
    unique("translation_progress_counts_key")
      .on(table.projectId, table.branchName, table.fileId, table.targetLocale, table.pluralCategory)
      .nullsNotDistinct(),
  ],
);

/**
 * Files and languages whose counts are out of date. Database triggers add a row in the transaction
 * that changes a string or a translation, and go-svc deletes the rows it has counted. Rows are only
 * ever added, never merged on write, so people who save in the same file do not wait for each other.
 */
export const translationProgressMarks = pgTable(
  "translation_progress_marks",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    /** No foreign key, so a save does not lock the project. */
    projectId: text("project_id").notNull(),
    branchName: text("branch_name").notNull(),
    /** Null for strings without a file. */
    fileId: uuid("file_id"),
    /** Null when the source strings changed: count every language of the file again. */
    targetLocale: text("target_locale"),
  },
  (table) => [
    index("idx_translation_progress_marks_project").on(table.projectId, table.branchName),
  ],
);

/** Projects whose counts are stored. A project without a row is counted from its translations. */
export const translationProgressProjects = pgTable("translation_progress_projects", {
  projectId: text("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  /** The counting rules used, `progressRulesVersion` in go-svc. Other versions are counted again. */
  rulesVersion: integer("rules_version").notNull(),
  countedAt: timestamp("counted_at", { withTimezone: true })
    .notNull()
    .default(sql`now()`),
});
