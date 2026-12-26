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

import type { UIMessage } from "ai";
import type { ActivityActorKind } from "@/lib/activity-log/activity-log-contract";

import {
  agentRunKindEnum,
  agentRunStatusEnum,
  externalTmsProviderKindEnum,
  inboxStatusEnum,
  interactionSourceEnum,
  messageSenderTypeEnum,
  workspaceAutomationKindEnum,
  workspaceAutomationRunStatusEnum,
  workspaceAutomationRunTriggerSourceEnum,
  workspaceAutomationStatusEnum,
} from "./enums";
import { githubInstallationRepositories, githubRepositoryAutomationJobs } from "./github";
import { organizations, users } from "./organizations";
import { jobs } from "./jobs";
import { projects } from "./projects";
import { projectContentSyncs } from "./project-content-sync";

/**
 * Stores persisted workspace automation definitions, including the user-authored guidance, selected language model, trigger settings, repository target, enabled tools, and scheduling state.
 */
export const workspaceAutomations = pgTable(
  "workspace_automations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    status: workspaceAutomationStatusEnum("status").notNull().default("active"),
    kind: workspaceAutomationKindEnum("kind").notNull().default("agent"),
    name: text("name").notNull(),
    instructions: text("instructions").notNull(),
    // Gateway model id used when this automation runs (orchestrator and nested agents).
    model: text("model").notNull().default("openai/gpt-6-luna"),
    triggerConfig: jsonb("trigger_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    githubInstallationRepositoryId: uuid("github_installation_repository_id").references(
      () => githubInstallationRepositories.id,
      { onDelete: "set null" },
    ),
    repositoryTarget: jsonb("repository_target")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    toolConfig: jsonb("tool_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    syncConfig: jsonb("sync_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    syncFingerprint: text("sync_fingerprint"),
    // Attached skill ids from the automation skill catalogue; their tools are stored in toolConfig.
    skillIds: jsonb("skill_ids")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Hyperlocalise project owned by the automation header; tools read this value.
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    /**
     * Set on the automation that belongs to a sync of a project's Sync page: it holds the settings
     * and the import state of a connected service. Such a row is `archived` and never listed, so
     * only its sync runs it.
     */
    projectContentSyncId: uuid("project_content_sync_id").references(() => projectContentSyncs.id, {
      onDelete: "cascade",
    }),
    configVersion: integer("config_version").notNull().default(1),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_workspace_automations_org_status").on(table.organizationId, table.status),
    index("idx_workspace_automations_org_next_run").on(table.organizationId, table.nextRunAt),
    index("idx_workspace_automations_github_repo").on(table.githubInstallationRepositoryId),
    index("idx_workspace_automations_org_project").on(table.organizationId, table.projectId),
    uniqueIndex("workspace_automations_project_content_sync_key").on(table.projectContentSyncId),
    uniqueIndex("workspace_automations_content_sync_fingerprint_key")
      .on(table.organizationId, table.projectId, table.syncFingerprint)
      .where(
        sql`${table.kind} = 'content_sync' AND ${table.projectId} IS NOT NULL AND ${table.syncFingerprint} IS NOT NULL`,
      ),
  ],
);

/**
 * Stores concrete workspace automation run history, including trigger context, input/output snapshots, errors, and optional linkage to deterministic GitHub repository automation jobs.
 */
export const workspaceAutomationRuns = pgTable(
  "workspace_automation_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => workspaceAutomations.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    triggerSource: workspaceAutomationRunTriggerSourceEnum("trigger_source").notNull(),
    status: workspaceAutomationRunStatusEnum("status").notNull().default("queued"),
    actorKind: text("actor_kind").$type<ActivityActorKind>().notNull().default("system"),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorCredentialId: text("actor_credential_id"),
    idempotencyKey: text("idempotency_key"),
    inputSnapshot: jsonb("input_snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    outputSummary: jsonb("output_summary")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    error: jsonb("error").$type<Record<string, unknown>>(),
    githubRepositoryAutomationJobId: uuid("github_repository_automation_job_id").references(
      () => githubRepositoryAutomationJobs.id,
      { onDelete: "set null" },
    ),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_workspace_automation_runs_automation_created").on(
      table.automationId,
      table.createdAt,
    ),
    index("idx_workspace_automation_runs_org_status").on(table.organizationId, table.status),
    /** The sweep that tells people of failed runs looks for recent ones in every workspace. */
    index("idx_workspace_automation_runs_failed")
      .on(table.updatedAt)
      .where(sql`${table.status} = 'failed'`),
    index("idx_workspace_automation_runs_org_created").on(table.organizationId, table.createdAt),
    uniqueIndex("idx_workspace_automation_runs_idempotency_key")
      .on(table.organizationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    uniqueIndex("idx_workspace_automation_runs_github_job")
      .on(table.githubRepositoryAutomationJobId)
      .where(sql`${table.githubRepositoryAutomationJobId} IS NOT NULL`),
  ],
);

/**
 * Records each orchestrator tool call of a workspace automation run, so a retried workflow step
 * can replay a finished call and refuse to repeat a side effect whose outcome is unknown.
 */
export const workspaceAutomationToolAttempts = pgTable(
  "workspace_automation_tool_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => workspaceAutomationRuns.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    toolCallId: text("tool_call_id").notNull(),
    toolName: text("tool_name").notNull(),
    status: text("status").$type<"started" | "succeeded" | "failed">().notNull(),
    output: jsonb("output").$type<Record<string, unknown>>(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("idx_workspace_automation_tool_attempts_call").on(table.runId, table.toolCallId),
  ],
);

/**
 * Stores provider-facing agent executions, including target provider job or task, run kind, actor, input snapshot, output summary, changed items, warnings, status, and linked job.
 */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    providerKind: externalTmsProviderKindEnum("provider_kind").notNull(),
    externalJobId: text("external_job_id").notNull(),
    externalTaskId: text("external_task_id"),
    kind: agentRunKindEnum("kind").notNull(),
    status: agentRunStatusEnum("status").notNull().default("queued"),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    inputSnapshot: jsonb("input_snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    outputSummary: jsonb("output_summary")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    changedItems: jsonb("changed_items")
      .$type<Record<string, unknown>[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    warnings: jsonb("warnings")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    hyperlocaliseJobId: text("hyperlocalise_job_id").references(() => jobs.id, {
      onDelete: "set null",
    }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_agent_runs_org_created").on(table.organizationId, table.createdAt),
    index("idx_agent_runs_org_provider_job").on(
      table.organizationId,
      table.providerKind,
      table.externalJobId,
    ),
    index("idx_agent_runs_org_provider_task").on(
      table.organizationId,
      table.providerKind,
      table.externalTaskId,
    ),
    index("idx_agent_runs_org_status").on(table.organizationId, table.status),
    index("idx_agent_runs_hyperlocalise_job").on(table.hyperlocaliseJobId),
    index("idx_agent_runs_org_actor").on(table.organizationId, table.actorUserId),
  ],
);

/**
 * Stores conversation or task threads created from chat, email, GitHub, or Slack. Interactions group messages, inbox items, files, jobs, and project context.
 */
export const interactions = pgTable(
  "interactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id"),
    source: interactionSourceEnum("source").notNull(),
    title: text("title").notNull(),
    sourceThreadId: text("source_thread_id"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("interactions_id_organization_id_key").on(table.id, table.organizationId),
    uniqueIndex("interactions_org_source_thread_id_key")
      .on(table.organizationId, table.source, table.sourceThreadId)
      .where(sql`${table.sourceThreadId} IS NOT NULL`),
    index("idx_interactions_org_last_message").on(table.organizationId, table.lastMessageAt),
  ],
);

/**
 * Stores the inbox projection for interactions, tracking active or archived status and organization/project scope for operator work queues.
 */
export const inboxItems = pgTable(
  "inbox_items",
  {
    interactionId: uuid("interaction_id")
      .primaryKey()
      .references(() => interactions.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id"),
    status: inboxStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [index("idx_inbox_items_org_status").on(table.organizationId, table.status)],
);

/**
 * Stores the chat-dock repository sandbox session for a web conversation so
 * repository tool turns can reuse the same Vercel sandbox across instances.
 */
export const interactionRepositorySessions = pgTable(
  "interaction_repository_sessions",
  {
    interactionId: uuid("interaction_id")
      .primaryKey()
      .references(() => interactions.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    session: jsonb("session").$type<Record<string, unknown>>().notNull(),
    version: integer("version").notNull().default(1),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_interaction_repository_sessions_org_expires").on(
      table.organizationId,
      table.expiresAt,
    ),
    index("idx_interaction_repository_sessions_expires").on(table.expiresAt),
  ],
);

/**
 * Stores individual messages inside an interaction thread, including sender type, optional sender email, text content, attachments, and creation time.
 */
export const interactionMessages = pgTable(
  "interaction_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    interactionId: uuid("interaction_id")
      .notNull()
      .references(() => interactions.id, { onDelete: "cascade" }),
    senderType: messageSenderTypeEnum("sender_type").notNull(),
    senderEmail: text("sender_email"),
    text: text("text").notNull(),
    parts: jsonb("parts").$type<UIMessage["parts"]>(),
    attachments:
      jsonb("attachments").$type<
        Array<{ id: string; filename: string; contentType: string; url: string }>
      >(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_interaction_messages_interaction_created").on(table.interactionId, table.createdAt),
  ],
);

export type ConversationRunStatus = "running" | "completed" | "interrupted" | "failed";

/**
 * One agent turn answering one user message in a chat conversation. The row exists so the turn
 * outlives the HTTP request that started it: the server keeps running after the client leaves,
 * writes a snapshot of the reply as it streams, and clients that reconnect read that snapshot.
 * `user_message_id` is unique, which also makes starting a turn idempotent.
 */
export const conversationRuns = pgTable(
  "conversation_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    interactionId: uuid("interaction_id")
      .notNull()
      .references(() => interactions.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userMessageId: uuid("user_message_id")
      .notNull()
      .references(() => interactionMessages.id, { onDelete: "cascade" }),
    status: text("status").$type<ConversationRunStatus>().notNull().default("running"),
    snapshotParts: jsonb("snapshot_parts").$type<UIMessage["parts"]>(),
    agentMessageId: uuid("agent_message_id").references(() => interactionMessages.id, {
      onDelete: "set null",
    }),
    cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("conversation_runs_user_message_id_key").on(table.userMessageId),
    index("idx_conversation_runs_interaction_created").on(table.interactionId, table.createdAt),
  ],
);

/**
 * Full tool results for an agent message whose stored parts carry a shortened copy. The chat
 * shows the short copy and loads this one when a reader expands the tool.
 */
export const interactionMessageToolOutputs = pgTable(
  "interaction_message_tool_outputs",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => interactionMessages.id, { onDelete: "cascade" }),
    toolCallId: text("tool_call_id").notNull(),
    output: jsonb("output").$type<unknown>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.toolCallId] })],
);
