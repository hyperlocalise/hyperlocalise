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
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { JobTemplateStep } from "@/lib/projects/job-templates/job-template-types";

import { organizations, users } from "./organizations";

/**
 * A saved chain of human steps: post-edit and proofread tasks, each with who does it and when it
 * is due. Applying a template makes ordinary jobs, one per step, chained with `after_job_id`;
 * nothing reads the template while they run, and editing it never changes jobs already made. See
 * `docs/adr/2026-12-07-job-templates-design.md` and `lib/projects/job-templates/`.
 */
export const jobTemplates = pgTable(
  "job_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Name shown in the template list, the create-job dialog and the Apply job template step.
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // Incremented on every save. Saves send the revision they started from; a stale one is refused.
    // Jobs record the revision that made them, and a published workflow pins one.
    revision: integer("revision").notNull().default(1),
    // `ai_translate`: applying also makes an AI translation job per file, and the first step comes
    // after it (MTPE). `none`: the first step comes after nothing, or after the job given when applied.
    head: text("head", { enum: ["none", "ai_translate"] })
      .notNull()
      .default("none"),
    // The steps in order, 1 to 10. People and teams are checked on save and again on apply.
    steps: jsonb("steps")
      .$type<JobTemplateStep[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // An archived template cannot be applied, but stays readable for the jobs it made.
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("job_templates_organization_id_name_key").on(table.organizationId, table.name),
    check("job_templates_head_check", sql`${table.head} in ('none', 'ai_translate')`),
  ],
);

/**
 * One apply of a job template under an idempotency key: the same key and request returns the
 * same chains instead of making new ones. Visual workflow runs use their run, step and iteration
 * as the key, so a retried step does not make a second set of tasks.
 */
export const jobTemplateApplications = pgTable(
  "job_template_applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    templateId: uuid("template_id")
      .notNull()
      .references(() => jobTemplates.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    // SHA-256 of the canonical request, to refuse a reused key with a different request.
    requestHash: text("request_hash").notNull(),
    // The chains the apply made, as the apply response gives them.
    result: jsonb("result").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("job_template_applications_organization_key").on(
      table.organizationId,
      table.idempotencyKey,
    ),
  ],
);
