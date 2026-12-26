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
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { jobTemplates } from "./job-templates";
import { organizations, teams, users } from "./organizations";
import { glossaries, memories } from "./translation-memory";

/**
 * A saved starting point for new native projects: locales, translation context, team, the
 * translation memories and glossaries to attach, and the content editor settings. Creating a
 * project from a template copies these values; later template edits do not touch the project.
 */
export const projectTemplates = pgTable(
  "project_templates",
  {
    // Stable template identifier.
    id: uuid("id").defaultRandom().primaryKey(),
    // Workspace that owns the template.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Who created the template.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Who last changed the template.
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Name shown in the template list and the New project dialog.
    name: text("name").notNull(),
    // What the template is for.
    description: text("description").notNull().default(""),
    // Source locale for projects created from the template.
    sourceLocale: text("source_locale").notNull(),
    // Target locales for projects created from the template.
    targetLocales: jsonb("target_locales")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Description copied to each new project.
    projectDescription: text("project_description").notNull().default(""),
    // Translation context copied to each new project.
    translationContext: text("translation_context").notNull().default(""),
    // Job template copied to each new project as its default for human steps.
    defaultJobTemplateId: uuid("default_job_template_id").references(() => jobTemplates.id, {
      onDelete: "set null",
    }),
    // Team new projects belong to. Null uses the creator's first team, as project creation does.
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    // Content editor settings copied to each new project.
    automaticallyGroupIdenticalStrings: boolean("automatically_group_identical_strings")
      .notNull()
      .default(false),
    sourceTextEditable: boolean("source_text_editable").notNull().default(false),
    /** Whether new projects ask for source text to be approved before translation, as on `projects`. */
    sourceReviewRequired: boolean("source_review_required").notNull().default(false),
    approvedTranslationsOnSourceChange: text("approved_translations_on_source_change", {
      enum: ["stay_approved", "needs_review"],
    })
      .notNull()
      .default("needs_review"),
    /** What new projects ask of a translation before delivering it, as on `projects`. */
    deliveryRequirement: text("delivery_requirement", {
      enum: ["any", "approved", "one_review", "two_reviews"],
    })
      .notNull()
      .default("any"),
    /**
     * Pre-translation (HL-1011): how a translation job fills strings before the model runs.
     * The lowest memory match score reused, 50 to 100; 100 reuses exact matches only.
     */
    pretranslationMemoryThreshold: integer("pretranslation_memory_threshold")
      .notNull()
      .default(100),
    /** Whether exact (100%) memory matches are saved as approved instead of needing review. */
    pretranslationConfirmExactMatches: boolean("pretranslation_confirm_exact_matches")
      .notNull()
      .default(false),
    /** Whether confirmed exact matches are also locked, so they skip post-editing. */
    pretranslationLockExactMatches: boolean("pretranslation_lock_exact_matches")
      .notNull()
      .default(false),
    /** Whether the model fills the strings the memory did not; off, they stay empty for people. */
    pretranslationAiFill: boolean("pretranslation_ai_fill").notNull().default(true),
    /**
     * Whether a string whose answer still breaks a glossary term after its retry is left empty
     * for people; off, the answer is saved for review.
     */
    pretranslationStrictTerminology: boolean("pretranslation_strict_terminology")
      .notNull()
      .default(false),
    /** Whether the model sees approved translations of similar strings from the project's memories. */
    pretranslationMemoryExamples: boolean("pretranslation_memory_examples")
      .notNull()
      .default(false),
    /**
     * QA checks copied to each new project (HL-1167). Null keeps the project default policy.
     * See `packages/qa/setting-checks/qa-policy.ts`.
     */
    qaCheckPolicy:
      jsonb("qa_check_policy").$type<
        import("@/packages/qa/setting-checks/qa-policy").QaCheckPolicy
      >(),
    /** QA scoring copied to each new project. Null keeps the project default. */
    qaScoringPolicy:
      jsonb("qa_scoring_policy").$type<
        import("@/packages/qa/setting-checks/qa-scoring").QaScoringPolicy
      >(),
    /** Custom placeholder patterns copied to each new project, as on `projects.placeholder_patterns`. */
    placeholderPatterns: jsonb("placeholder_patterns")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_templates_organization_id_name_key").on(table.organizationId, table.name),
    index("idx_project_templates_team_id").on(table.teamId),
    check(
      "project_templates_approved_translations_on_source_change_check",
      sql`${table.approvedTranslationsOnSourceChange} in ('stay_approved', 'needs_review')`,
    ),
    check(
      "project_templates_delivery_requirement_check",
      sql`${table.deliveryRequirement} in ('any', 'approved', 'one_review', 'two_reviews')`,
    ),
    check(
      "project_templates_pretranslation_memory_threshold_check",
      sql`${table.pretranslationMemoryThreshold} between 50 and 100`,
    ),
  ],
);

/** Translation memories a template attaches to each new project, in priority order. */
export const projectTemplateMemories = pgTable(
  "project_template_memories",
  {
    templateId: uuid("template_id")
      .notNull()
      .references(() => projectTemplates.id, { onDelete: "cascade" }),
    memoryId: uuid("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    // Lower values are searched first, as on project_memories.
    priority: integer("priority").notNull().default(0),
    /**
     * How new projects use the memory: working, master or reference. Null on templates saved
     * before roles existed: the first active native memory is then working and the rest are
     * reference.
     */
    role: text("role"),
    /** For a master: whether approved translations are promoted when a task chain finishes. */
    autoPromote: boolean("auto_promote").notNull().default(true),
  },
  (table) => [
    uniqueIndex("project_template_memories_template_memory_key").on(
      table.templateId,
      table.memoryId,
    ),
    index("idx_project_template_memories_memory_id").on(table.memoryId),
    check(
      "project_template_memories_role_check",
      sql`${table.role} IS NULL OR ${table.role} IN ('working', 'master', 'reference')`,
    ),
  ],
);

/** Glossaries a template attaches to each new project, in priority order. */
export const projectTemplateGlossaries = pgTable(
  "project_template_glossaries",
  {
    templateId: uuid("template_id")
      .notNull()
      .references(() => projectTemplates.id, { onDelete: "cascade" }),
    glossaryId: uuid("glossary_id")
      .notNull()
      .references(() => glossaries.id, { onDelete: "cascade" }),
    // Lower values load first, as on project_glossaries.
    priority: integer("priority").notNull().default(0),
  },
  (table) => [
    uniqueIndex("project_template_glossaries_template_glossary_key").on(
      table.templateId,
      table.glossaryId,
    ),
    index("idx_project_template_glossaries_glossary_id").on(table.glossaryId),
  ],
);
