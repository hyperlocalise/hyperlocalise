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
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { JobEventType } from "@/lib/job-events/job-events-contract";

import {
  externalTmsProviderKindEnum,
  jobAssigneeTypeEnum,
  jobAssignmentModeEnum,
  jobAudienceEntryKindEnum,
  jobAutoAssignStrategyEnum,
  jobKindEnum,
  jobStatusEnum,
  translationJobOutcomeKindEnum,
  translationJobTypeEnum,
  usageEventStatusEnum,
  usageFeatureIdEnum,
  organizationMembershipRoleEnum,
} from "./enums";
import { organizations, teams, users } from "./organizations";
import { projects } from "./projects";
import { organizationApiKeys } from "./integrations";
import { interactions } from "./agents";
import { repositorySourceFileVersions } from "./files";

/**
 * Stores the canonical workspace job record used by APIs, workers, inbox workflows, usage tracking, and status views across translation, review, sync, and other job kinds.
 */
export const jobs = pgTable(
  "jobs",
  {
    // Stable job identifier returned to clients and used for status lookups.
    id: text("id").primaryKey(),
    // Tenant that owns this job, stored directly for workspace-level job queries.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Optional project context. Some jobs are workspace-level rather than project-level.
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    // User who triggered the job, stored as an internal user ID.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Owner assigned for review or human oversight.
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    // The vendor team a task was given to. Its managers hand it to a person in the team
    // (ownerUserId) or back to the team (no person); see `team-task.ts`.
    ownerTeamId: uuid("owner_team_id").references(() => teams.id, { onDelete: "set null" }),
    // Discriminator for the logical assignee. `user` uses ownerUserId; `agent` has no user row.
    assigneeType: jobAssigneeTypeEnum("assignee_type"),
    // High-level job category used by routing, workers, and workspace job lists.
    kind: jobKindEnum("kind").notNull(),
    // App-level lifecycle state mirrored into Postgres for UI/API reads.
    status: jobStatusEnum("status").notNull().default("queued"),
    // Monotonic optimistic-concurrency token advanced by every canonical job update.
    version: integer("version").notNull().default(1),
    // Canonical job input stored as domain data, not workflow engine state.
    inputPayload: jsonb("input_payload").$type<unknown>().notNull(),
    // Terminal job output persisted for retrieval after execution completes.
    outcomePayload: jsonb("outcome_payload").$type<unknown>(),
    // Last human-readable failure message captured for debugging and UI display.
    lastError: text("last_error"),
    // External workflow execution reference for tracing across orchestration systems.
    workflowRunId: text("workflow_run_id"),
    // Link back to the API key that created this job, for audit.
    apiKeyId: uuid("api_key_id").references(() => organizationApiKeys.id, {
      onDelete: "set null",
    }),
    // Link back to the interaction that created this job, for Inbox display.
    interactionId: uuid("interaction_id").references(() => interactions.id, {
      onDelete: "set null",
    }),
    // Explicit inspectable context packet assembled before execution.
    contextSnapshot: jsonb("context_snapshot")
      .$type<unknown>()
      .default(sql`'{}'::jsonb`),
    // What the job gave the model (trigger, model, guideline versions, glossaries): ids and
    // counts only. Shape is `GenerationProvenance` in `generation-provenance.ts`.
    generationProvenance: jsonb("generation_provenance").$type<Record<string, unknown>>(),
    // When the job record was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When job state last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    // When the job entered a terminal state, if it has completed.
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // When and by whom the failure was dismissed for the whole workspace, so the job no longer asks
    // for attention. The job stays failed; a retry clears both.
    failureDismissedAt: timestamp("failure_dismissed_at", { withTimezone: true }),
    failureDismissedByUserId: uuid("failure_dismissed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // When a native job is due. Provider-backed jobs keep the provider's date on externalJobDetails.
    dueAt: timestamp("due_at", { withTimezone: true }),
    // The job a task for people comes after. While that job is unfinished the task waits, as
    // `queued`; see `waiting-task.ts`.
    afterJobId: text("after_job_id").references((): AnyPgColumn => jobs.id, {
      onDelete: "set null",
    }),
    // How a task for people finds its owner. With `claim`, anyone eligible in its audience
    // (`jobAudienceEntries`) takes it; see `task-audience.ts`.
    assignmentMode: jobAssignmentModeEnum("assignment_mode").notNull().default("direct"),
    // With `auto`: how the platform picks the owner when the task opens.
    autoStrategy: jobAutoAssignStrategyEnum("auto_strategy"),
    // A different reviewer: the owner of the task this one comes after may not own this one.
    excludeAfterJobOwner: boolean("exclude_after_job_owner").notNull().default(false),
    // A different reviewer from every earlier step: whoever owns a job reached by following
    // after_job_id back (at most 10 jobs) may not own this one. See `different-reviewer.ts`.
    excludeAllEarlierOwners: boolean("exclude_all_earlier_owners").notNull().default(false),
    // People who may never own this task, for example the person who edited it before review.
    excludedUserIds: uuid("excluded_user_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    // Tell the creator and project managers if nobody has claimed the task this long after it opened.
    claimWithinHours: integer("claim_within_hours"),
    // A manager marked the whole job as urgent.
    isUrgent: boolean("is_urgent").notNull().default(false),
    // The AI credit the job was estimated to use when someone made it, to compare with what it did.
    estimatedAiCostUsd: numeric("estimated_ai_cost_usd", { precision: 20, scale: 9 }),
    // Files of a job on chosen strings that a manager marked as urgent (repositorySourceFiles).
    urgentSourceFileIds: uuid("urgent_source_file_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
  },
  (table) => [
    index("idx_jobs_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_jobs_org_due_at").on(table.organizationId, table.dueAt),
    index("idx_jobs_project_created_at").on(table.projectId, table.createdAt),
    // Job lists and the overview read newest-updated first.
    index("idx_jobs_project_updated_at").on(
      table.projectId,
      table.updatedAt.desc(),
      table.id.desc(),
    ),
    index("idx_jobs_org_updated_at").on(
      table.organizationId,
      table.updatedAt.desc(),
      table.id.desc(),
    ),
    // Open and failed job counts per project and per workspace.
    index("idx_jobs_project_status").on(table.projectId, table.status),
    index("idx_jobs_org_status").on(table.organizationId, table.status),
    index("idx_jobs_created_by_user_id").on(table.createdByUserId),
    index("idx_jobs_owner_user_id").on(table.ownerUserId),
    index("idx_jobs_owner_team_id")
      .on(table.ownerTeamId)
      .where(sql`${table.ownerTeamId} IS NOT NULL`),
    index("idx_jobs_assignee_type").on(table.assigneeType),
    index("idx_jobs_kind_status").on(table.kind, table.status),
    index("idx_jobs_workflow_run_id").on(table.workflowRunId),
    index("idx_jobs_status").on(table.status),
    index("idx_jobs_interaction").on(table.interactionId),
    index("idx_jobs_api_key_id").on(table.apiKeyId),
    index("idx_jobs_after_job_id")
      .on(table.afterJobId)
      .where(sql`${table.afterJobId} IS NOT NULL`),
    // Due-date reminders (`runJobDueReminderSweep`) read open, owned tasks by due date across
    // every workspace; idx_jobs_org_due_at leads with the workspace and cannot serve that.
    index("idx_jobs_open_owned_due_at")
      .on(table.dueAt)
      .where(
        sql`${table.dueAt} IS NOT NULL AND ${table.ownerUserId} IS NOT NULL AND ${table.status} IN ('queued', 'running', 'waiting_for_review')`,
      ),
    // Unclaimed tasks: what the Available list and the unclaimed reminder read.
    index("idx_jobs_unclaimed")
      .on(table.organizationId, table.status)
      .where(sql`${table.assignmentMode} <> 'direct' AND ${table.ownerUserId} IS NULL`),
    // Tasks a visual workflow step created, looked up by the step key's prefix within a project.
    index("idx_jobs_project_workflow_step_key")
      .on(
        table.projectId,
        sql`(${table.inputPayload} -> 'metadata' ->> 'workflowStepKey') text_pattern_ops`,
      )
      .where(sql`(${table.inputPayload} -> 'metadata' ->> 'workflowStepKey') IS NOT NULL`),
  ],
);

/**
 * A note on a job that only managers read, such as the budget or the real deadline. It has a table
 * of its own because everything that reads `jobs`, such as vendors' pages, webhooks, the public API
 * and agents, must never carry it. Only go-svc's `project-job-manager-note.go` reads it.
 */
export const jobManagerNotes = pgTable(
  "job_manager_notes",
  {
    jobId: text("job_id")
      .primaryKey()
      .references(() => jobs.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Empty once the note was removed. The row stays, so that `version` never starts again.
    body: text("body").notNull(),
    // Goes up with each save. A save names the version its writer read.
    version: integer("version").notNull().default(1),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_job_manager_notes_organization").on(table.organizationId),
    index("idx_job_manager_notes_updated_by_user").on(table.updatedByUserId),
  ],
);

/**
 * What people write to each other on a job of ours, in threads of one level. Everyone who may open
 * the job's page reads them, a vendor included. Only go-svc's `project-job-comments.go` uses it.
 */
export const jobComments = pgTable(
  "job_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    /** The first comment of the thread. Null for that one. */
    parentId: uuid("parent_id").references((): AnyPgColumn => jobComments.id, {
      onDelete: "cascade",
    }),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    mentionedUserIds: jsonb("mentioned_user_ids")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** When the author last changed the text. */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_job_comments_job_created").on(table.jobId, table.createdAt, table.id),
    index("idx_job_comments_organization").on(table.organizationId),
    index("idx_job_comments_parent").on(table.parentId),
    index("idx_job_comments_author").on(table.authorUserId),
  ],
);

/**
 * Who may take a task for people (`jobs.assignment_mode` `claim`): any mix of people and teams,
 * each optionally narrowed to some workspace roles. Team membership is read live, so someone who
 * joins the team later can take the task. See `src/lib/projects/jobs/task-audience.ts` and
 * docs/adr/2026-12-05-task-audiences-design.md.
 */
export const jobAudienceEntries = pgTable(
  "job_audience_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    kind: jobAudienceEntryKindEnum("kind").notNull(),
    // Set when kind is `user`.
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    // Set when kind is `team`.
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    // Narrows the entry to people with one of these workspace roles. Null for any role.
    roles: organizationMembershipRoleEnum("roles").array(),
    // Where the entry is in the list, from 0. "First" auto-assignment follows it.
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("job_audience_entries_job_user_key")
      .on(table.jobId, table.userId)
      .where(sql`${table.userId} IS NOT NULL`),
    uniqueIndex("job_audience_entries_job_team_key")
      .on(table.jobId, table.teamId)
      .where(sql`${table.teamId} IS NOT NULL`),
    // Audience reads, replacement and the cascade from jobs filter on job_id alone.
    index("idx_job_audience_entries_job").on(table.jobId, table.position),
    index("idx_job_audience_entries_user")
      .on(table.userId)
      .where(sql`${table.userId} IS NOT NULL`),
    index("idx_job_audience_entries_team")
      .on(table.teamId)
      .where(sql`${table.teamId} IS NOT NULL`),
    check(
      "job_audience_entries_one_target",
      sql`(${table.kind} = 'user' AND ${table.userId} IS NOT NULL AND ${table.teamId} IS NULL) OR (${table.kind} = 'team' AND ${table.teamId} IS NOT NULL AND ${table.userId} IS NULL)`,
    ),
  ],
);

/**
 * What a person answered when a task for people was given or offered to them: they accepted it, or
 * declined it, perhaps with a reason. One row per task and person, the latest answer. A task whose
 * owner has no `accepted` row is an offer still waiting for an answer; the work is not blocked
 * meanwhile. Someone who declined is not offered the task again until its audience changes or a
 * manager gives it to them. See docs/adr/2026-12-24-accept-decline-tasks-design.md.
 */
export const jobTaskAnswers = pgTable(
  "job_task_answers",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    answer: text("answer").$type<"accepted" | "declined">().notNull(),
    // Why they declined, in their own words.
    reason: text("reason"),
    answeredAt: timestamp("answered_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.jobId, table.userId] }),
    index("idx_job_task_answers_user").on(table.userId),
    index("idx_job_task_answers_organization").on(table.organizationId),
    check("job_task_answers_answer", sql`${table.answer} IN ('accepted', 'declined')`),
  ],
);

/**
 * Stores translation-specific details for jobs, including string versus file mode, optional source file version, and the outcome kind expected by consumers.
 */
export const translationJobDetails = pgTable(
  "translation_job_details",
  {
    // One-to-one extension row for jobs whose kind is "translation".
    jobId: text("job_id")
      .primaryKey()
      .references(() => jobs.id, { onDelete: "cascade" }),
    // Translation subtype; string jobs are supported first, file jobs can follow.
    type: translationJobTypeEnum("type").notNull(),
    sourceFileVersionId: uuid("source_file_version_id").references(
      () => repositorySourceFileVersions.id,
      { onDelete: "set null" },
    ),
    // Describes the shape of a successful translation result or terminal error payload.
    outcomeKind: translationJobOutcomeKindEnum("outcome_kind"),
  },
  (table) => [
    index("idx_translation_job_details_type").on(table.type),
    index("idx_translation_job_details_source_file_version").on(table.sourceFileVersionId),
    index("idx_translation_job_details_outcome_kind").on(table.outcomeKind),
  ],
);

/**
 * Remembers the `Idempotency-Key` a public API client sent with `POST /api/v1/jobs`, so a retried request returns the job it already created instead of creating another.
 */
export const publicJobIdempotencyKeys = pgTable(
  "public_job_idempotency_keys",
  {
    // Keys are unique per workspace, whichever API key or agent sent them.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // The client's key, as sent.
    key: text("key").notNull(),
    // SHA-256 of the validated request body, so a reused key with a different body is refused.
    requestHash: text("request_hash").notNull(),
    // The job the first request created.
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.key] }),
    index("idx_public_job_idempotency_keys_job").on(table.jobId),
  ],
);

/** Maps one durable visual-workflow step execution to the single translation job it created. */
export const workflowTranslationJobIdempotencyKeys = pgTable(
  "workflow_translation_job_idempotency_keys",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.key] }),
    index("idx_workflow_translation_job_idempotency_job").on(table.jobId),
  ],
);

/**
 * Append-only progress log for a job: workflow stages, per-locale progress, and user actions. Drives the job detail activity feed.
 */
export const jobEvents = pgTable(
  "job_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Groups events into run attempts; null for user actions outside a run.
    workflowRunId: text("workflow_run_id"),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    type: text("type").$type<JobEventType>().notNull(),
    locale: text("locale"),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [index("idx_job_events_job_created_at").on(table.jobId, table.createdAt)],
);

/**
 * Stores metered usage events tied to organizations, features, actors, API keys, jobs, and interactions so billing can reserve, accept, reject, and track usage.
 */
export const usageEvents = pgTable(
  "usage_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    featureId: usageFeatureIdEnum("feature_id").notNull(),
    status: usageEventStatusEnum("status").notNull().default("reserved"),
    operationKey: text("operation_key").notNull(),
    quantity: integer("quantity").notNull().default(1),
    estimatedAmountUsd: numeric("estimated_amount_usd", { precision: 20, scale: 9 }),
    amountUsd: numeric("amount_usd", { precision: 20, scale: 9 }),
    modelId: text("model_id"),
    providerGenerationId: text("provider_generation_id"),
    credentialSource: text("credential_source"),
    reservationKey: text("reservation_key"),
    dimensions: jsonb("dimensions")
      .$type<Record<string, string | number | boolean | null>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    source: text("source").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    apiKeyId: uuid("api_key_id").references(() => organizationApiKeys.id, { onDelete: "set null" }),
    jobId: text("job_id").references(() => jobs.id, { onDelete: "set null" }),
    interactionId: uuid("interaction_id").references(() => interactions.id, {
      onDelete: "set null",
    }),
    autumnTrackedAt: timestamp("autumn_tracked_at", { withTimezone: true }),
    autumnTrackError: text("autumn_track_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("usage_events_operation_key_key").on(table.operationKey),
    index("idx_usage_events_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_usage_events_feature_status").on(table.featureId, table.status),
    index("idx_usage_events_job_id").on(table.jobId),
  ],
);

/**
 * Stores review-specific job configuration such as criteria, target locale, and structured review settings.
 */
export const reviewJobDetails = pgTable("review_job_details", {
  jobId: text("job_id")
    .primaryKey()
    .references(() => jobs.id, { onDelete: "cascade" }),
  criteria: text("criteria").notNull().default(""),
  targetLocale: text("target_locale"),
  config: jsonb("config")
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
});

/**
 * Stores sync-specific job configuration such as connector kind, direction, and provider or repository identifiers.
 */
export const syncJobDetails = pgTable("sync_job_details", {
  jobId: text("job_id")
    .primaryKey()
    .references(() => jobs.id, { onDelete: "cascade" }),
  connectorKind: text("connector_kind").notNull(),
  direction: text("direction").notNull(),
  externalIdentifiers: jsonb("external_identifiers")
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
});

/**
 * Stores asset-management job configuration, including asset type, operation, and structured options.
 */
export const assetManagementJobDetails = pgTable("asset_management_job_details", {
  jobId: text("job_id")
    .primaryKey()
    .references(() => jobs.id, { onDelete: "cascade" }),
  assetType: text("asset_type").notNull(),
  operation: text("operation").notNull(),
  config: jsonb("config")
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
});

/**
 * Stores provider-originated job records mirrored from external TMS systems, including provider status, task identifiers, target locales, assignments, payload, and optional native job linkage.
 */
export const externalJobDetails = pgTable(
  "external_job_details",
  {
    // One-to-one extension row for jobs that originated from an external TMS provider.
    jobId: text("job_id")
      .primaryKey()
      .references(() => jobs.id, { onDelete: "cascade" }),
    // Tenant that owns this external job, denormalized for unique index scoping.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Provider that owns this external job.
    providerKind: externalTmsProviderKindEnum("provider_kind").notNull(),
    // Provider-scoped job identifier used for idempotent upserts.
    externalJobId: text("external_job_id").notNull(),
    // Optional provider task identifier when the provider uses a job/task hierarchy.
    externalTaskId: text("external_task_id"),
    // Raw provider status string preserved for diagnostics.
    externalStatus: text("external_status").notNull(),
    // Human-readable title from the provider.
    title: text("title").notNull().default(""),
    // Provider due date, if available.
    dueDate: timestamp("due_date", { withTimezone: true }),
    // Target locales from the provider job payload.
    targetLocales: jsonb("target_locales")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Assigned user identifiers (emails or external IDs) from the provider.
    assignedUsers: jsonb("assigned_users")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Direct URL to the job in the provider UI.
    externalUrl: text("external_url"),
    // Sync state tracked independently of provider status for UI badges.
    syncState: text("sync_state").notNull().default("pending"),
    // Raw provider payload retained for debugging and forward compatibility.
    providerPayload: jsonb("provider_payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Optional link to a native Hyperlocalise job created when agent work is started.
    linkedJobId: text("linked_job_id").references(() => jobs.id, { onDelete: "set null" }),
    // When the external job record was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the external job record was last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_external_job_details_provider_kind").on(table.providerKind),
    index("idx_external_job_details_external_job_id").on(table.externalJobId),
    index("idx_external_job_details_external_task_id").on(table.externalTaskId),
    index("idx_external_job_details_sync_state").on(table.syncState),
    index("idx_external_job_details_linked_job").on(table.linkedJobId),
    uniqueIndex("idx_external_job_details_provider_job_unique").on(
      table.organizationId,
      table.externalJobId,
      table.providerKind,
    ),
  ],
);
