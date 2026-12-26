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

import { externalTmsProviderKindEnum, projectGrantRoleEnum, projectSourceEnum } from "./enums";
import { jobTemplates } from "./job-templates";
import { organizations, teams, users } from "./organizations";
import { organizationExternalTmsProviderCredentials } from "./providers";

// Keys are static issue template keys (e.g. "tpl_context_request") defined in
// packages/queries/creating-queries/issue-sheet-templates.ts. Kept as plain strings here rather than
// importing that module's union type, since template definitions are app-layer code and this is
// the database schema layer.
export type ProjectIssueTemplateConfig = {
  defaultTemplateKey?: string;
  assigneeByTemplate?: Record<string, string>;
};

/**
 * Stores localization projects, whether native or external-TMS-backed. Projects carry translation context, locale metadata, provider links, and ownership information used by jobs and assets.
 */
export const projects = pgTable(
  "projects",
  {
    // Stable project identifier used by jobs and future translation assets.
    id: text("id").primaryKey(),
    // Tenant that owns this project, stored as an internal organization ID.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Team that owns this project for membership-scoped access.
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "restrict" }),
    // User who created the project, stored as an internal user ID.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // User who last updated project metadata, stored as an internal user ID.
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Human-readable project name shown in app lists and settings.
    name: text("name").notNull(),
    // Short prefix for human-readable issue IDs (e.g. HL → HL-123). Unique per organization.
    // Default is only for schema migrations on existing rows; app code always sets a real prefix.
    identifier: text("identifier")
      .notNull()
      .default(sql`'P' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 9))`),
    // Last allocated per-project issue serial number.
    issueNumberSeq: integer("issue_number_seq").notNull().default(0),
    // Optional long-form description for operator context.
    description: text("description").notNull().default(""),
    // Shared project-level translation guidance injected into job execution.
    translationContext: text("translation_context").notNull().default(""),
    // The job template the create-job dialog offers first for this project's human steps.
    defaultJobTemplateId: uuid("default_job_template_id").references(() => jobTemplates.id, {
      onDelete: "set null",
    }),
    // Where this project originated from.
    source: projectSourceEnum("source").notNull().default("native"),
    // Provider kind when sourced from external TMS.
    externalProviderKind: externalTmsProviderKindEnum("external_provider_kind"),
    // External provider credential backing this project.
    externalProviderCredentialId: uuid("external_provider_credential_id").references(
      () => organizationExternalTmsProviderCredentials.id,
      { onDelete: "set null" },
    ),
    // Stable project ID from the external TMS provider.
    externalProjectId: text("external_project_id"),
    // Source locale from provider metadata.
    sourceLocale: text("source_locale"),
    // Target locales from provider metadata.
    targetLocales: jsonb("target_locales")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Languages the owning team works on. Empty means every language of the project, including
    // ones added later. Shares through project_access_grants are limited separately.
    owningTeamLocales: text("owning_team_locales")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // Export codes by project locale (`{ "pt-BR": "pt_BR" }`): downloads, builds, the CLI and
    // OTA name files and folders by the mapped code.
    localeCodeMapping: jsonb("locale_code_mapping")
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Optional direct project URL in provider UI.
    externalProjectUrl: text("external_project_url"),
    // Whether provider reports this project as active.
    isActive: boolean("is_active").notNull().default(true),
    // Last successful sync timestamp.
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    // Last sync failure timestamp and message.
    lastSyncErrorAt: timestamp("last_sync_error_at", { withTimezone: true }),
    lastSyncErrorMessage: text("last_sync_error_message"),
    // Raw provider metadata for debugging and forward compatibility.
    providerMetadata: jsonb("provider_metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Project-admin-configured issue template defaults. Empty object means "no default", so
    // existing projects are unaffected until an admin opts in. Template definitions themselves are
    // static code (see packages/queries/creating-queries/issue-sheet-templates.ts); this column only stores
    // the per-project binding of which template (if any) is the default and which assignee (if
    // any) each template should prefill.
    issueTemplateConfig: jsonb("issue_template_config")
      .$type<ProjectIssueTemplateConfig>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // AI is off for this project, whatever its team and workspace say. See `organizations.aiDisabled`.
    aiDisabled: boolean("ai_disabled").notNull().default(false),
    // Explicit opt-in for CAT grouping. HL-619 consumes this policy without rewriting string data.
    automaticallyGroupIdenticalStrings: boolean("automatically_group_identical_strings")
      .notNull()
      .default(false),
    /**
     * Whether source text may be edited in the platform. Off, an import replaces the platform's
     * source text with the file's; on, an import keeps platform edits and reports clashes.
     */
    sourceTextEditable: boolean("source_text_editable").notNull().default(false),
    /**
     * Whether source text needs a person's approval before it is translated. On, a string without
     * `projectTranslationKeys.sourceApprovedAt` is skipped by translation jobs and takes no
     * translation. The rule is in `lib/projects/source-review/source-review.ts`.
     */
    sourceReviewRequired: boolean("source_review_required").notNull().default(false),
    /**
     * The staging pages that may show this project's drafts in a live preview, one address each.
     * go-svc checks them and signs the sessions (`apps/go-svc/live-preview.go`).
     */
    livePreviewUrls: jsonb("live_preview_urls").$type<string[]>().notNull().default([]),
    // Changes whenever grouping policy changes so open CAT workspaces can defer a safe refresh.
    contentEditorGroupingRevision: integer("cat_grouping_revision").notNull().default(0),
    /**
     * What a source text change does to a key's approved translations: `stay_approved` leaves
     * them alone; `needs_review` moves them to `needs_review`. Every source writer follows it.
     * New projects default to `needs_review`; projects created before keep their setting.
     */
    approvedTranslationsOnSourceChange: text("approved_translations_on_source_change", {
      enum: ["stay_approved", "needs_review"],
    })
      .notNull()
      .default("needs_review"),
    /**
     * What a translation needs before it leaves the project (downloads, sync, integrations, OTA
     * releases): `any` leaves it to each way out, `approved` asks for an approval, `one_review` and
     * `two_reviews` also for that many finished review tasks, each by another person. The rule is
     * in `lib/projects/delivery/delivery-requirement.ts`.
     */
    deliveryRequirement: text("delivery_requirement", {
      enum: ["any", "approved", "one_review", "two_reviews"],
    })
      .notNull()
      .default("any"),
    /**
     * Native QA scan cadence. `off` is manual only. `daily` lets the QA cron
     * start a scan when the last run is older than a day.
     */
    qaScanCadence: text("qa_scan_cadence", { enum: ["off", "daily"] })
      .notNull()
      .default("off"),
    qaCheckPolicy: jsonb("qa_check_policy")
      .$type<import("@/packages/qa/setting-checks/qa-policy").QaCheckPolicy>()
      .notNull()
      .default(
        sql`'{"not_localized":{"enabled":true,"severity":"error"},"whitespace_only":{"enabled":true,"severity":"warning"},"same_as_source":{"enabled":true,"severity":"warning"},"escaped_char_mismatch":{"enabled":true,"severity":"warning"},"length":{"enabled":true,"severity":"error"},"placeholder_mismatch":{"enabled":true,"severity":"error"},"glossary_violation":{"enabled":true,"severity":"warning"},"format":{"enabled":true,"severity":"error"},"spelling":{"enabled":true,"severity":"warning"},"numbers_mismatch":{"enabled":false,"severity":"warning"},"punctuation_mismatch":{"enabled":true,"severity":"warning"},"character_case_mismatch":{"enabled":false,"severity":"warning"},"whitespace_mismatch":{"enabled":true,"severity":"warning"}}'::jsonb`,
      ),
    /**
     * MQM quality scoring for QA scans: on/off, pass threshold and per-check penalties.
     * See `packages/qa/setting-checks/qa-scoring.ts`.
     */
    qaScoringPolicy: jsonb("qa_scoring_policy")
      .$type<import("@/packages/qa/setting-checks/qa-scoring").QaScoringPolicy>()
      .notNull()
      .default(sql`'{"enabled":false,"passThreshold":95,"penalties":{}}'::jsonb`),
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
     * When the whole project is due. New jobs start with it, and open jobs due on the same moment
     * move along when it changes. Native projects only.
     */
    dueAt: timestamp("due_at", { withTimezone: true }),
    qaScanLastRunAt: timestamp("qa_scan_last_run_at", { withTimezone: true }),
    /**
     * Custom placeholder regular expressions every file uses unless it sets its own
     * (`repository_source_files.placeholder_patterns` is null). See `lib/i18n/placeholder-patterns.ts`.
     */
    placeholderPatterns: jsonb("placeholder_patterns")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /**
     * The icon people picked for the project: an icon or an emoji on a pastel color. Null shows
     * one picked from the project ID. See `packages/projects/choosing-project-icons/project-icon.ts`.
     */
    icon: jsonb("icon").$type<
      import("@/packages/projects/choosing-project-icons/project-icon").ProjectIcon
    >(),
    // When the project record was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When project metadata was last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("projects_id_organization_id_key").on(table.id, table.organizationId),
    uniqueIndex("projects_organization_id_identifier_key").on(
      table.organizationId,
      table.identifier,
    ),
    uniqueIndex("projects_org_provider_external_project_key").on(
      table.organizationId,
      table.externalProviderKind,
      table.externalProjectId,
    ),
    index("idx_projects_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_projects_team_id").on(table.teamId),
    index("idx_projects_created_by_user_id").on(table.createdByUserId),
    check("projects_identifier_format_check", sql`${table.identifier} ~ '^[A-Z][A-Z0-9]{0,9}$'`),
    check("projects_issue_number_seq_check", sql`${table.issueNumberSeq} >= 0`),
    check("projects_qa_scan_cadence_check", sql`${table.qaScanCadence} in ('off', 'daily')`),
    check(
      "projects_approved_translations_on_source_change_check",
      sql`${table.approvedTranslationsOnSourceChange} in ('stay_approved', 'needs_review')`,
    ),
    check(
      "projects_delivery_requirement_check",
      sql`${table.deliveryRequirement} in ('any', 'approved', 'one_review', 'two_reviews')`,
    ),
    check(
      "projects_pretranslation_memory_threshold_check",
      sql`${table.pretranslationMemoryThreshold} between 50 and 100`,
    ),
  ],
);

/**
 * Shares a project with a team or one person beyond its owning team, with a role and the
 * languages it covers. An empty `locales` list means every target language of the project. A
 * grant only narrows what the person's workspace role allows; see
 * `lib/projects/access/project-grant-policy.ts`. Vendor teams are never given a grant.
 */
export const projectAccessGrants = pgTable(
  "project_access_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Exactly one of team or user.
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    role: projectGrantRoleEnum("role").notNull().default("translator"),
    locales: text("locales")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_access_grants_project_team_key").on(table.projectId, table.teamId),
    uniqueIndex("project_access_grants_project_user_key").on(table.projectId, table.userId),
    index("idx_project_access_grants_org_team").on(table.organizationId, table.teamId),
    index("idx_project_access_grants_org_user").on(table.organizationId, table.userId),
    check(
      "project_access_grants_single_principal",
      sql`num_nonnulls(${table.teamId}, ${table.userId}) = 1`,
    ),
  ],
);
