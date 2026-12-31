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
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { agentRuns, workspaceAutomations } from "./agents";
import { jobs } from "./jobs";
import { guidelineDocuments } from "./knowledge-memory";
import { organizations, users } from "./organizations";
import { webhookEndpoints } from "./outbound-webhooks";
import { projectTranslationComments, projectTranslationKeys } from "./project-strings";
import { projectContentSyncs } from "./project-content-sync";
import { projects } from "./projects";
import { glossaries } from "./translation-memory";
import { translationQaRuns } from "./translation-qa";
import { visualWorkflowApprovalRequests } from "./visual-workflow-approvals";
import { visualWorkflows } from "./visual-workflows";

export type IssueSheetColumnConfig = {
  options?: { id: string; label: string; color?: string }[];
  agentKind?: "context" | "suggest_fix" | "custom";
  autoRun?: "never" | "on_create" | "on_source_change";
  readonly?: boolean;
};

export const issueSheetIssues = pgTable(
  "issue_sheet_issues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Per-project serial used to build identifier at create time.
    // Default is only for schema migrations on existing rows; app code always sets the next serial.
    number: integer("number")
      .notNull()
      .default(sql`(floor(random() * 2147483646) + 1)::integer`),
    // Human-readable display ID (e.g. HL-123). Immutable after create.
    // Default is only for schema migrations on existing rows; app code always sets PREFIX-N.
    identifier: text("identifier")
      .notNull()
      .default(
        sql`'I' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)) || '-' || ((floor(random() * 2147483646) + 1)::integer)::text`,
      ),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    issueType: text("issue_type").notNull().default("general_question"),
    status: text("status").notNull().default("open"),
    targetLocale: text("target_locale"),
    sourcePath: text("source_path"),
    segmentId: text("segment_id"),
    translationKeyId: uuid("translation_key_id").references(() => projectTranslationKeys.id, {
      onDelete: "set null",
    }),
    linkedCommentId: uuid("linked_comment_id").references(() => projectTranslationComments.id, {
      onDelete: "set null",
    }),
    linkedAgentRunId: uuid("linked_agent_run_id").references(() => agentRuns.id, {
      onDelete: "set null",
    }),
    linkKind: text("link_kind"),
    linkLabel: text("link_label"),
    linkUrl: text("link_url"),
    externalRef: text("external_ref"),
    // Which static issue template (if any) prefilled this issue at creation time.
    // Provenance only: no FK to a template table (definitions are static code, not rows), and
    // deliberately not kept in sync with issueType if the two diverge after creation.
    templateKey: text("template_key"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    reporterUserId: uuid("reporter_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assigneeUserId: uuid("assignee_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_issue_sheet_issues_org_project_status").on(
      table.organizationId,
      table.projectId,
      table.status,
      table.createdAt,
    ),
    index("idx_issue_sheet_issues_project_locale").on(table.projectId, table.targetLocale),
    // Workspace-wide open issue counts filter by status without a project.
    index("idx_issue_sheet_issues_org_status").on(table.organizationId, table.status),
    index("idx_issue_sheet_issues_linked_comment").on(table.linkedCommentId),
    index("idx_issue_sheet_issues_translation_key").on(table.translationKeyId),
    index("idx_issue_sheet_issues_org_project_number").on(
      table.organizationId,
      table.projectId,
      table.number,
    ),
    uniqueIndex("issue_sheet_issues_project_number_key").on(table.projectId, table.number),
    uniqueIndex("issue_sheet_issues_project_identifier_key").on(table.projectId, table.identifier),
    uniqueIndex("issue_sheet_issues_project_external_ref_key")
      .on(table.projectId, table.externalRef)
      .where(sql`${table.externalRef} IS NOT NULL`),
    // QA pages look up the query that was created from each finding.
    index("idx_issue_sheet_issues_project_qa_finding")
      .on(table.projectId, sql`(${table.metadata} -> 'qaFinding' ->> 'findingId')`)
      .where(sql`(${table.metadata} -> 'qaFinding' ->> 'findingId') IS NOT NULL`),
    check("issue_sheet_issues_number_check", sql`${table.number} >= 1`),
  ],
);

export const issueSheetColumns = pgTable(
  "issue_sheet_columns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    layer: text("layer").notNull().default("custom"),
    type: text("type").notNull(),
    config: jsonb("config")
      .$type<IssueSheetColumnConfig>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    sortOrder: integer("sort_order").notNull().default(0),
    hidden: boolean("hidden").notNull().default(false),
    icon: text("icon"),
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
    uniqueIndex("issue_sheet_columns_project_key").on(table.projectId, table.key),
    index("idx_issue_sheet_columns_org_project").on(table.organizationId, table.projectId),
  ],
);

export const issueSheetRowValues = pgTable(
  "issue_sheet_row_values",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    columnId: uuid("column_id")
      .notNull()
      .references(() => issueSheetColumns.id, { onDelete: "cascade" }),
    value: jsonb("value").$type<unknown>(),
    computedAt: timestamp("computed_at", { withTimezone: true }),
    computedByAgentRunId: uuid("computed_by_agent_run_id").references(() => agentRuns.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("issue_sheet_row_values_issue_column").on(table.issueId, table.columnId),
    index("idx_issue_sheet_row_values_org_project").on(table.organizationId, table.projectId),
    index("idx_issue_sheet_row_values_column").on(table.columnId),
  ],
);

export type IssueCommentAuthorKind = "user" | "agent";
export type IssueCommentAgentReplyStatus = "queued" | "running" | "done" | "failed";

/**
 * Stores discussion comments on issue sheet issues using Path Enumeration
 * (materialized path) for threaded replies without recursive CTEs.
 */
export const issueSheetComments = pgTable(
  "issue_sheet_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    path: text("path").notNull(),
    depth: integer("depth").notNull().default(0),
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** `agent` for the Hyperlocalise agent, which has no user row: `author_user_id` is then null. */
    authorKind: text("author_kind").$type<IssueCommentAuthorKind>().notNull().default("user"),
    body: text("body").notNull(),
    mentionedUserIds: jsonb("mentioned_user_ids")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    mentionedIssueIds: jsonb("mentioned_issue_ids")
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
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: "issue_sheet_comments_parent_id_issue_sheet_comments_id_fk",
    }).onDelete("cascade"),
    uniqueIndex("issue_sheet_comments_issue_path_key").on(table.issueId, table.path),
    index("idx_issue_sheet_comments_issue_created").on(table.issueId, table.createdAt, table.id),
    index("idx_issue_sheet_comments_org_project_issue").on(
      table.organizationId,
      table.projectId,
      table.issueId,
    ),
    index("idx_issue_sheet_comments_parent").on(table.parentId),
    check("issue_sheet_comments_author_kind_check", sql`${table.authorKind} in ('user', 'agent')`),
  ],
);

/**
 * One reply the Hyperlocalise agent owes to a comment that mentions it. go-svc writes the row with
 * the comment and asks this app to run it (`issue-agent-reply-service.ts`). A comment gets at most
 * one reply. `attempt` goes up on each retry, so a run that was given up on cannot post late.
 */
export const issueCommentAgentReplies = pgTable(
  "issue_comment_agent_replies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    requestCommentId: uuid("request_comment_id")
      .notNull()
      .references(() => issueSheetComments.id, { onDelete: "cascade" }),
    replyCommentId: uuid("reply_comment_id").references(() => issueSheetComments.id, {
      onDelete: "set null",
    }),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: text("status").$type<IssueCommentAgentReplyStatus>().notNull().default("queued"),
    attempt: integer("attempt").notNull().default(1),
    errorCode: text("error_code"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("issue_comment_agent_replies_request_comment_key").on(table.requestCommentId),
    index("idx_issue_comment_agent_replies_issue").on(table.issueId),
    index("idx_issue_comment_agent_replies_reply_comment").on(table.replyCommentId),
    check(
      "issue_comment_agent_replies_status_check",
      sql`${table.status} in ('queued', 'running', 'done', 'failed')`,
    ),
  ],
);

export type IssueSheetActivityAssigneeChangedPayload = {
  previousAssigneeUserId: string | null;
  nextAssigneeUserId: string | null;
};

export type IssueSheetActivityIssueCreatedPayload = Record<string, never>;

export type IssueSheetActivityStatusChangedPayload = {
  previousStatus: string;
  nextStatus: string;
};

export type IssueSheetActivityIssueTypeChangedPayload = {
  previousIssueType: string;
  nextIssueType: string;
};

export type IssueSheetActivityPriorityChangedPayload = {
  previousPriority: string | null;
  nextPriority: string;
};

export type IssueSheetActivityRelationshipAddedPayload = {
  relatedIssueId: string;
  kind: string;
};

export type IssueSheetActivityRelationshipRemovedPayload = {
  relatedIssueId: string;
  kind: string;
};

export type IssueSheetActivityPayload =
  | IssueSheetActivityAssigneeChangedPayload
  | IssueSheetActivityIssueCreatedPayload
  | IssueSheetActivityStatusChangedPayload
  | IssueSheetActivityIssueTypeChangedPayload
  | IssueSheetActivityPriorityChangedPayload
  | IssueSheetActivityRelationshipAddedPayload
  | IssueSheetActivityRelationshipRemovedPayload;

/**
 * Stores non-comment issue events (assignee changes, and later status/link events)
 * for a unified discussion feed alongside comments.
 */
export const issueSheetActivities = pgTable(
  "issue_sheet_activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    type: text("type").notNull(),
    payload: jsonb("payload")
      .$type<IssueSheetActivityPayload>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_issue_sheet_activities_issue_created").on(table.issueId, table.createdAt, table.id),
    index("idx_issue_sheet_activities_org_project_issue").on(
      table.organizationId,
      table.projectId,
      table.issueId,
    ),
  ],
);

export const issueSheetRelationshipKinds = ["related", "blocks", "duplicate_of"] as const;
export type IssueSheetRelationshipKind = (typeof issueSheetRelationshipKinds)[number];

/**
 * Stores directed issue-to-issue relationships (related, blocks, duplicate_of).
 * "blocked_by" is not stored separately — it's the inverse read of a "blocks" row
 * (relatedIssueId = this issue, kind = "blocks" means "this issue is blocked by issueId").
 */
export const issueSheetRelationships = pgTable(
  "issue_sheet_relationships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    relatedIssueId: uuid("related_issue_id")
      .notNull()
      .references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_issue_sheet_relationships_issue_kind").on(table.issueId, table.kind),
    index("idx_issue_sheet_relationships_related_kind").on(table.relatedIssueId, table.kind),
    uniqueIndex("issue_sheet_relationships_edge_key").on(
      table.issueId,
      table.relatedIssueId,
      table.kind,
    ),
    uniqueIndex("issue_sheet_relationships_one_canonical_key")
      .on(table.issueId)
      .where(sql`${table.kind} = 'duplicate_of'`),
  ],
);

export type IssueNotificationType =
  | "assigned"
  | "mentioned"
  | "comment"
  /** Someone resolved a comment thread on a string that the reader follows (subject: the comment). */
  | "comment_resolved"
  | "status_changed"
  | "assignee_changed"
  | "source_mistake_raised"
  | "qa_errors_increased"
  | "qa_scan_failed"
  | "job_assigned"
  | "job_ready_for_review"
  | "job_opened"
  | "job_available"
  | "job_unclaimed"
  /** Someone declined a task, and nobody is left who could do it (subject: the task). */
  | "job_declined"
  | "job_completed"
  | "job_cancelled"
  | "job_due_soon"
  | "job_overdue"
  /** The task's due date was changed or removed; for its owner. */
  | "job_due_changed"
  /** A manager marked the task, or some of its files, as urgent; for its owner. */
  | "job_marked_urgent"
  /** A task the reader made is past its due date in someone else's hands (actor: its owner). */
  | "job_late"
  /** A job the reader started ended with an error. */
  | "job_failed"
  /** A reviewer sent a string back to the reader, its last translator (subject: the reason's comment). */
  | "sent_back"
  /**
   * The source text of approved strings the reader translated, has a task on or approved changed, so
   * they are in review again (subject: the project, or the task they reach the strings through).
   */
  | "source_changed"
  /** Someone answered the reader's query about a string of their task (subject: the task). */
  | "query_answered"
  /** A manager approved or rejected terms the reader proposed (subject: the glossary). */
  | "glossary_proposal_approved"
  | "glossary_proposal_rejected"
  /** Proposed terms wait for the reader's review: one unread for each glossary (subject: the glossary). */
  | "glossary_proposals_waiting"
  /** A workflow waits for the reader, or a team they are in, to approve (subject: the request). */
  | "approval_requested"
  /** The same request, when it is about to expire. It takes the place of the first notice. */
  | "approval_due_soon"
  /**
   * Runs of a workflow or automation the reader made fail (subject: the workflow or automation). Sent
   * once until a run works again.
   */
  | "run_failed"
  /**
   * A guideline's linked document can't be read any more (subject: the guideline). Sent once to the
   * people who manage guidelines, until a check works again.
   */
  | "guideline_source_failed"
  /** A project with open jobs is due within days, or past its due date; for localization managers. */
  | "project_due_soon"
  | "project_overdue"
  /** Little or no AI credit is left (subject: the workspace). Each once per billing period, for admins. */
  | "ai_credit_low"
  | "ai_credit_used_up"
  /** AI credit could not be topped up by itself (subject: the workspace); for admins. */
  | "auto_topup_failed"
  /** Someone who can't change the plan asks for more of it (subject: the workspace); for admins. */
  | "plan_change_requested"
  /** A webhook endpoint was switched off after too many failed deliveries; for admins. */
  | "webhook_stopped"
  /** A project's content sync fails. Sent once to admins, until a run works again. */
  | "content_sync_failed";

export type IssueNotificationPayload = {
  /**
   * Notification subject: the issue title, the project name for QA alerts, the job title for
   * job notifications, the string key for string comment notifications, the workflow or automation
   * name for approval requests and failed runs, the project's name for its due date and content
   * syncs, the webhook's description or host, or the workspace's name for AI credit and plan requests.
   */
  issueTitle: string;
  /** Missing for glossary and guideline notifications, approval requests and failed runs. */
  projectId?: string;
  /** Glossary proposal notifications: the glossary, and the proposed term's concept and language. */
  glossaryId?: string;
  glossaryName?: string;
  conceptId?: string;
  /** How many proposals a review covered, or how many wait for the reader to review them. */
  proposalCount?: number;
  /** Why the terms were rejected: a preset reason and the reviewer's own words. */
  reasonCode?: string;
  reviewNote?: string;
  /** `source_changed`: how many strings, in which files and on which branch. */
  stringCount?: number;
  sourcePaths?: string[];
  branch?: string;
  /**
   * `source_changed` and `glossary_proposals_waiting`: the time of the newest change or proposal it
   * covers; the next one starts after it.
   */
  changedUntil?: string;
  /** The query a `query_answered` notification is about; its subject is the reader's task. */
  queryId?: string;
  /** The Inbox conversation an approval request is answered in. */
  interactionId?: string;
  /** `guideline_source_failed`: the guideline. Its reason is in `errorCode`. */
  guidelineDocumentId?: string;
  /** `run_failed`: the workflow or automation, the run and what went wrong. */
  visualWorkflowId?: string;
  automationId?: string;
  runId?: string;
  errorMessage?: string;
  /** `content_sync_failed`: the sync and the service it reads. Its reason is in `errorCode` and
   * `errorMessage`. */
  contentSyncId?: string;
  syncProvider?: string;
  /** `auto_topup_failed` has only its reason, an `AutoTopupFailure`, in `errorCode`. */
  /** `plan_change_requested`: what is asked for, the plan, and how much of it was used. */
  planFeatureId?: string;
  planName?: string;
  planUsed?: number;
  planLimit?: number;
  /** `project_due_soon` and `project_overdue`: jobs still open when it was sent. */
  openJobCount?: number;
  jobKind?: string;
  /** `job_declined`: why, in the words of the person who declined. */
  declineReason?: string;
  /** A task that is new to the reader: the source words of its strings, each string once. */
  wordCount?: number;
  dueAt?: string | null;
  /** `job_due_changed`: the due date the reader was last told, null when there was none. */
  previousDueAt?: string | null;
  /** `job_marked_urgent`: whether the whole task is urgent, and which of its files are. */
  urgent?: boolean;
  urgentFiles?: { id: string; path: string }[];
  targetLocale?: string | null;
  targetLocales?: string[];
  translationKeyId?: string;
  externalStringId?: string;
  sourcePath?: string;
  /** Root comment of the string comment thread the notification is about. */
  threadCommentId?: string;
  errorCount?: number;
  errorsChange?: number;
  errorCode?: string | null;
  commentId?: string;
  commentExcerpt?: string;
  /** `agent` when the Hyperlocalise agent did it. The notification then has no actor user. */
  actorKind?: "agent";
  previousStatus?: string;
  nextStatus?: string;
  /** A `sent_back` notification's task that the send back opened again for the reader. */
  reopenedJobId?: string;
  previousAssigneeUserId?: string | null;
  nextAssigneeUserId?: string | null;
};

/**
 * Explicit issue subscriptions for users who should receive updates.
 * Rows are created by watch, assignment, comments, and mentions; removed only
 * by explicit unwatch or issue deletion (cascade).
 */
export const issueSheetSubscriptions = pgTable(
  "issue_sheet_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("issue_sheet_subscriptions_issue_user_key").on(table.issueId, table.userId),
    index("idx_issue_sheet_subscriptions_user_org").on(table.userId, table.organizationId),
  ],
);

/**
 * In-app inbox notifications for Issue Sheet activity (assignment, mentions,
 * comments, and relevant changes for subscribers), QA scan alerts, tasks, string comments and
 * glossary proposals. Every row references exactly one subject, except `source_changed`, which can be
 * about its project alone.
 */
export const issueNotifications = pgTable(
  "issue_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Null only for glossaries, guidelines, approval requests, failed runs, webhooks, AI credit and
    // plan requests, which belong to the organization.
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    issueId: uuid("issue_id").references(() => issueSheetIssues.id, { onDelete: "cascade" }),
    qaRunId: uuid("qa_run_id").references(() => translationQaRuns.id, { onDelete: "cascade" }),
    jobId: text("job_id").references(() => jobs.id, { onDelete: "cascade" }),
    translationCommentId: uuid("translation_comment_id").references(
      () => projectTranslationComments.id,
      { onDelete: "cascade" },
    ),
    glossaryId: uuid("glossary_id").references(() => glossaries.id, { onDelete: "cascade" }),
    approvalRequestId: uuid("approval_request_id").references(
      () => visualWorkflowApprovalRequests.id,
      { onDelete: "cascade" },
    ),
    visualWorkflowId: uuid("visual_workflow_id").references(() => visualWorkflows.id, {
      onDelete: "cascade",
    }),
    automationId: uuid("automation_id").references(() => workspaceAutomations.id, {
      onDelete: "cascade",
    }),
    guidelineDocumentId: uuid("guideline_document_id").references(() => guidelineDocuments.id, {
      onDelete: "cascade",
    }),
    webhookEndpointId: uuid("webhook_endpoint_id").references(() => webhookEndpoints.id, {
      onDelete: "cascade",
    }),
    contentSyncId: uuid("content_sync_id").references(() => projectContentSyncs.id, {
      onDelete: "cascade",
    }),
    type: text("type").$type<IssueNotificationType>().notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload")
      .$type<IssueNotificationPayload>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    /** Sent to the reader in Slack, or not wanted there. */
    slackedAt: timestamp("slacked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("issue_notifications_recipient_dedupe_key").on(
      table.recipientUserId,
      table.dedupeKey,
    ),
    index("idx_issue_notifications_recipient_org_created").on(
      table.recipientUserId,
      table.organizationId,
      table.createdAt,
    ),
    index("idx_issue_notifications_recipient_org_unread").on(
      table.recipientUserId,
      table.organizationId,
      table.readAt,
    ),
    index("idx_issue_notifications_issue").on(table.issueId),
    index("idx_issue_notifications_qa_run").on(table.qaRunId),
    index("idx_issue_notifications_job").on(table.jobId),
    index("idx_issue_notifications_translation_comment").on(table.translationCommentId),
    check(
      "issue_notifications_single_subject",
      sql`num_nonnulls(${table.issueId}, ${table.qaRunId}, ${table.jobId}, ${table.translationCommentId}, ${table.glossaryId}, ${table.approvalRequestId}, ${table.visualWorkflowId}, ${table.automationId}, ${table.guidelineDocumentId}, ${table.webhookEndpointId}, ${table.contentSyncId}) = case when ${table.type} in ('project_due_soon', 'project_overdue', 'ai_credit_low', 'ai_credit_used_up', 'auto_topup_failed', 'plan_change_requested') or (${table.type} = 'source_changed' and ${table.jobId} is null) then 0 else 1 end`,
    ),
    check(
      "issue_notifications_project_or_organization_subject",
      sql`${table.projectId} is not null or ${table.glossaryId} is not null or ${table.approvalRequestId} is not null or ${table.visualWorkflowId} is not null or ${table.automationId} is not null or ${table.guidelineDocumentId} is not null or ${table.webhookEndpointId} is not null or ${table.type} in ('ai_credit_low', 'ai_credit_used_up', 'auto_topup_failed', 'plan_change_requested')`,
    ),
    index("idx_issue_notifications_glossary").on(table.glossaryId),
    index("idx_issue_notifications_approval_request").on(table.approvalRequestId),
    index("idx_issue_notifications_visual_workflow").on(table.visualWorkflowId),
    index("idx_issue_notifications_automation").on(table.automationId),
    index("idx_issue_notifications_guideline_document").on(table.guidelineDocumentId),
    index("idx_issue_notifications_webhook_endpoint").on(table.webhookEndpointId),
    index("idx_issue_notifications_content_sync").on(table.contentSyncId),
    index("idx_issue_notifications_email_digest").on(
      table.emailedAt,
      table.readAt,
      table.createdAt,
    ),
  ],
);

/** `digest` groups the updates of each 15 minutes, `daily` those of a day into one morning email. */
export const USER_NOTIFICATION_EMAIL_FORMATS = ["digest", "immediate", "daily"] as const;
export type UserNotificationEmailFormat = (typeof USER_NOTIFICATION_EMAIL_FORMATS)[number];

/** What a notification is about, as people choose it. The types in each: `notification-choices.ts`. */
export const NOTIFICATION_GROUPS = [
  "tasks",
  "claimable",
  "mentions",
  "queries",
  "qa",
  "glossaries",
  "projects",
  "workspace",
] as const;
export type NotificationGroup = (typeof NOTIFICATION_GROUPS)[number];

/** Slack starts with the few things that can't wait: tasks, mentions and a workspace in trouble. */
export const DEFAULT_SLACK_OFF: NotificationGroup[] = [
  "claimable",
  "queries",
  "qa",
  "glossaries",
  "projects",
];

/** How much someone hears of one project. Without a row they hear of everything. */
export type ProjectNotificationLevel = "mentions" | "muted";

/**
 * Account-scoped preferences for Issue Sheet Inbox email delivery.
 * Subscribe/watch remains eligibility; this table only controls the email channel.
 */
export const userNotificationPreferences = pgTable("user_notification_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  emailEnabled: boolean("email_enabled").notNull().default(false),
  emailFormat: text("email_format")
    .$type<UserNotificationEmailFormat>()
    .notNull()
    .default("digest"),
  // Whether to hear about tasks the person can claim (`job_available`). Not only email: off
  // means no Inbox notice either.
  availableTasksEnabled: boolean("available_tasks_enabled").notNull().default(true),
  // Groups the person turned off for a channel. A new group or type is therefore on for everyone.
  // The notifications are still made, and hidden or not emailed.
  inboxOff: text("inbox_off").array().$type<NotificationGroup[]>().notNull().default([]),
  emailOff: text("email_off").array().$type<NotificationGroup[]>().notNull().default([]),
  slackOff: text("slack_off")
    .array()
    .$type<NotificationGroup[]>()
    .notNull()
    .default(DEFAULT_SLACK_OFF),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date()),
});

/**
 * A workspace's own words for one of its notification emails. go-svc keeps them
 * (`settings-notification-emails.go`); this app puts them in the emails it sends.
 */
export const notificationEmailTexts = pgTable(
  "notification_email_texts",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type: text("type").$type<IssueNotificationType>().notNull(),
    /** The language of the readers it is for, or "all" for those whose language has no text. */
    locale: text("locale").notNull(),
    /** Blank for our own subject. A row with both blank stays, so that its revision only grows. */
    subject: text("subject").notNull().default(""),
    message: text("message").notNull().default(""),
    /** Goes up with every save, so that two people editing one email don't undo each other. */
    revision: integer("revision").notNull().default(1),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.type, table.locale] })],
);

/** Projects someone hears less of, in the Inbox and by email. */
export const userProjectNotificationLevels = pgTable(
  "user_project_notification_levels",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    level: text("level").$type<ProjectNotificationLevel>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.projectId] }),
    index("idx_user_project_notification_levels_project").on(table.projectId),
    check("user_project_notification_levels_level", sql`${table.level} in ('mentions', 'muted')`),
  ],
);

/**
 * People who get their notifications as Slack direct messages, for each workspace. The team is the
 * Slack workspace they were found in: when an admin connects another one, this no longer counts.
 */
export const userSlackConnections = pgTable(
  "user_slack_connections",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    slackTeamId: text("slack_team_id").notNull(),
    slackUserId: text("slack_user_id").notNull(),
    /** Only what happens after this is sent. */
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.organizationId] }),
    index("idx_user_slack_connections_organization").on(table.organizationId),
  ],
);
