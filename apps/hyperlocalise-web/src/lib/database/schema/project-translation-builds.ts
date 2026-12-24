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
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import type { PseudoTranslationOptions } from "@/lib/projects/files/pseudo-translation";

import { storedFiles } from "./files";
import { organizations, users } from "./organizations";
import { projects } from "./projects";

/** A file and locale left out of a build, and why. */
export type ProjectTranslationBuildSkippedFile = {
  sourcePath: string;
  locale: string;
  reason: string;
};

/** A file and locale a build could not write. */
export type ProjectTranslationBuildFailedFile = {
  sourcePath: string;
  locale: string;
  code: string;
  message: string;
};

/**
 * A project build: every chosen file in every chosen locale, rendered with the same options as
 * a single download and packed into one zip. Runs in the background; the zip is a stored file.
 */
export const projectTranslationBuilds = pgTable(
  "project_translation_builds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade", onUpdate: "cascade" }),
    status: text("status", { enum: ["queued", "running", "finished", "failed"] })
      .notNull()
      .default("queued"),
    branchName: text("branch_name").notNull().default("main"),
    locales: jsonb("locales").$type<string[]>().notNull(),
    /** The files asked for; null builds every file on the branch. */
    sourcePaths: jsonb("source_paths").$type<string[] | null>(),
    approvedOnly: boolean("approved_only").notNull().default(false),
    skipUntranslatedStrings: boolean("skip_untranslated_strings").notNull().default(false),
    skipUntranslatedFiles: boolean("skip_untranslated_files").notNull().default(false),
    /** Set when the build has a pseudo-translation, whose locale is the only one in `locales`. */
    pseudo: jsonb("pseudo").$type<PseudoTranslationOptions | null>(),
    pathTemplate: text("path_template").notNull(),
    progressTotal: integer("progress_total").notNull().default(0),
    progressDone: integer("progress_done").notNull().default(0),
    fileCount: integer("file_count").notNull().default(0),
    skipped: jsonb("skipped")
      .$type<ProjectTranslationBuildSkippedFile[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    failures: jsonb("failures")
      .$type<ProjectTranslationBuildFailedFile[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Why the whole build failed. */
    error: text("error"),
    /** The zip, once the build is finished. */
    storedFileId: text("stored_file_id").references(() => storedFiles.id, {
      onDelete: "set null",
    }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_project_translation_builds_project_created").on(table.projectId, table.createdAt),
  ],
);
