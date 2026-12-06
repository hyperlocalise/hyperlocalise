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
import {
  pgTable,
  primaryKey,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { visualWorkflows } from "./visual-workflows";
import { visualWorkflowRuns } from "./visual-workflow-runs";
export const visualWorkflowVersions = pgTable(
  "visual_workflow_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => visualWorkflows.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    definition: jsonb("definition").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("visual_workflow_version_unique").on(table.workflowId, table.version)],
);
export const visualWorkflowCredentials = pgTable("visual_workflow_credentials", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  encryptedValue: jsonb("encrypted_value").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const visualWorkflowOutbox = pgTable("visual_workflow_outbox", {
  runId: uuid("run_id")
    .primaryKey()
    .references(() => visualWorkflowRuns.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  workflowId: uuid("workflow_id")
    .notNull()
    .references(() => visualWorkflows.id, { onDelete: "cascade" }),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
/**
 * Who a round-robin Pick assignee step chose last, per rule, so the next run picks the person
 * after them even when the rule's people change in between.
 */
export const visualWorkflowAssignmentCursors = pgTable(
  "visual_workflow_assignment_cursors",
  {
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => visualWorkflows.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    // The rule's id, or "fallback" for the people used when no rule matches.
    ruleId: text("rule_id").notNull(),
    // A WorkOS user ID or a Crowdin user ID, by where the step's people come from.
    lastAssigneeId: text("last_assignee_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.workflowId, table.nodeId, table.ruleId] })],
);

/**
 * The person a round-robin step already chose for one step run. Retries look this up so a later
 * run that moved the cursor cannot make the same step pick again.
 */
export const visualWorkflowAssignmentPicks = pgTable(
  "visual_workflow_assignment_picks",
  {
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => visualWorkflows.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    ruleId: text("rule_id").notNull(),
    stepKey: text("step_key").notNull(),
    assigneeId: text("assignee_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workflowId, table.nodeId, table.ruleId, table.stepKey] }),
  ],
);

/** What a gathered notification will send: a Slack channel, or an email's fields. */
export type VisualWorkflowPendingMessageTarget =
  | { kind: "slack"; channelId: string }
  | {
      kind: "email";
      provider: string;
      workosUserId?: string;
      from: string;
      recipients: string;
      subject: string;
    };

/**
 * A notification a step chose to hold and send with others (`VisualNotifySend`). Rows of one
 * step that share `gatherKey` leave together as one message once `dueAt` passes; the sweep claims
 * them with `claimedAt` and sets `sentAt` once they are sent.
 */
export const visualWorkflowPendingMessages = pgTable(
  "visual_workflow_pending_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => visualWorkflows.id, { onDelete: "cascade" }),
    runId: uuid("run_id").references(() => visualWorkflowRuns.id, { onDelete: "set null" }),
    nodeId: text("node_id").notNull(),
    /** The step and its target, so only messages bound for the same place are joined. */
    gatherKey: text("gather_key").notNull(),
    /** The step run that queued it, so a retried step queues nothing twice. */
    stepKey: text("step_key").notNull(),
    target: jsonb("target").$type<VisualWorkflowPendingMessageTarget>().notNull(),
    message: text("message").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /**
     * When a sweep took the row to send it. A row is only marked sent after its send succeeded, so
     * a sweep that dies in between leaves a claim that lapses and the next sweep sends the row.
     */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("visual_workflow_pending_messages_step_key").on(table.workflowId, table.stepKey),
    index("idx_visual_workflow_pending_messages_due").on(table.sentAt, table.dueAt),
    index("idx_visual_workflow_pending_messages_gather").on(table.gatherKey, table.sentAt),
  ],
);

/**
 * The first Slack message a run posted to a channel, so later steps of the run that ask to
 * reply in its thread can.
 */
export const visualWorkflowSlackThreads = pgTable(
  "visual_workflow_slack_threads",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => visualWorkflowRuns.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull(),
    threadTs: text("thread_ts").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.runId, table.channelId] })],
);

/**
 * A named set of languages kept for the workspace ("Tier 1", "CJK"), offered wherever a
 * workflow step chooses languages.
 */
export const workspaceLanguageGroups = pgTable(
  "workspace_language_groups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    locales: text("locales").array().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspace_language_groups_org_name").on(table.organizationId, table.name),
  ],
);
