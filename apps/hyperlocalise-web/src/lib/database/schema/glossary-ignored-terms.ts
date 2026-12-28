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
import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { users } from "./organizations";
import { glossaries } from "./translation-memory";

/**
 * Words found in a project's files that someone decided are not terms, so the next search for
 * glossary terms leaves them out. go-svc reads and writes these rows.
 */
export const glossaryIgnoredTerms = pgTable(
  "glossary_ignored_terms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    glossaryId: uuid("glossary_id")
      .notNull()
      .references(() => glossaries.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("glossary_ignored_terms_glossary_term_key").on(
      table.glossaryId,
      sql`lower(${table.term})`,
    ),
  ],
);
