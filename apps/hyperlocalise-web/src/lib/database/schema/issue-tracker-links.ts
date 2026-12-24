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
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { organizations, users } from "./organizations";
import { projectTranslationKeys } from "./project-strings";
import { projects } from "./projects";
import { translationQaFindings } from "./translation-qa";

/** Where an issue is made. */
export type IssueTracker = "linear" | "jira";

/**
 * The issue made from a finding in an issue tracker, so that a finding is not sent twice to the
 * same one. Each scan writes new findings: go-svc matches the later ones to this row by string,
 * language and check.
 */
export const issueTrackerLinks = pgTable(
  "issue_tracker_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    tracker: text("tracker").$type<IssueTracker>().notNull(),
    findingId: uuid("finding_id")
      .notNull()
      .references(() => translationQaFindings.id, { onDelete: "cascade" }),
    translationKeyId: uuid("translation_key_id").references(() => projectTranslationKeys.id, {
      onDelete: "set null",
    }),
    targetLocale: text("target_locale").notNull(),
    checkType: text("check_type").notNull(),
    /** Such as ENG-12. Null while the tracker is creating the issue. */
    identifier: text("identifier"),
    url: text("url"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The finding is first, so that the index serves its foreign key too.
    uniqueIndex("issue_tracker_links_finding").on(table.findingId, table.tracker),
    index("idx_issue_tracker_links_segment").on(
      table.projectId,
      table.translationKeyId,
      table.targetLocale,
      table.checkType,
    ),
    // Serves the key foreign key's set null.
    index("idx_issue_tracker_links_key").on(table.translationKeyId),
  ],
);
