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
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { organizations, users } from "./organizations";
import { projects } from "./projects";

/**
 * Stores one organization-level markdown memory note for localization guidance.
 */
export const knowledgeMemories = pgTable(
  "knowledge_memories",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organizations.id, { onDelete: "cascade" }),
    revisionId: uuid("revision_id").notNull().defaultRandom(),
    version: integer("version").notNull().default(1),
    content: text("content").notNull().default(""),
    summary: text("summary").notNull().default("Initial version"),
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
    uniqueIndex("knowledge_memories_revision_id_key").on(table.revisionId),
    check("knowledge_memories_content_length_check", sql`char_length(${table.content}) <= 50000`),
    check("knowledge_memories_summary_length_check", sql`char_length(${table.summary}) <= 160`),
    check("knowledge_memories_version_check", sql`${table.version} >= 1`),
  ],
);

/**
 * Stores immutable snapshots after an organization memory revision is superseded.
 */
export const knowledgeMemoryRevisions = pgTable(
  "knowledge_memory_revisions",
  {
    id: uuid("id").primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    content: text("content").notNull(),
    summary: text("summary").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("knowledge_memory_revisions_org_version_key").on(
      table.organizationId,
      table.version,
    ),
    check(
      "knowledge_memory_revisions_content_length_check",
      sql`char_length(${table.content}) <= 50000`,
    ),
    check(
      "knowledge_memory_revisions_summary_length_check",
      sql`char_length(${table.summary}) <= 160`,
    ),
    check("knowledge_memory_revisions_version_check", sql`${table.version} >= 1`),
  ],
);

/**
 * Stores one project-level markdown guideline for localization guidance.
 */
export const projectKnowledgeMemories = pgTable(
  "project_knowledge_memories",
  {
    projectId: text("project_id")
      .primaryKey()
      .references(() => projects.id, { onDelete: "cascade" }),
    revisionId: uuid("revision_id").notNull().defaultRandom(),
    version: integer("version").notNull().default(1),
    content: text("content").notNull().default(""),
    summary: text("summary").notNull().default("Initial version"),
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
    uniqueIndex("project_knowledge_memories_revision_id_key").on(table.revisionId),
    check(
      "project_knowledge_memories_content_length_check",
      sql`char_length(${table.content}) <= 50000`,
    ),
    check(
      "project_knowledge_memories_summary_length_check",
      sql`char_length(${table.summary}) <= 160`,
    ),
    check("project_knowledge_memories_version_check", sql`${table.version} >= 1`),
  ],
);

/**
 * Stores immutable snapshots after a project guideline revision is superseded.
 */
export const projectKnowledgeMemoryRevisions = pgTable(
  "project_knowledge_memory_revisions",
  {
    id: uuid("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    content: text("content").notNull(),
    summary: text("summary").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("project_knowledge_memory_revisions_project_version_key").on(
      table.projectId,
      table.version,
    ),
    check(
      "project_knowledge_memory_revisions_content_length_check",
      sql`char_length(${table.content}) <= 50000`,
    ),
    check(
      "project_knowledge_memory_revisions_summary_length_check",
      sql`char_length(${table.summary}) <= 160`,
    ),
    check("project_knowledge_memory_revisions_version_check", sql`${table.version} >= 1`),
  ],
);

/**
 * @deprecated The typed workspace guideline note is retired; org-wide guideline
 * documents use guideline_document_projects instead. The table is created by
 * migration 0181 so fresh databases match the historical shape, but nothing
 * reads or writes it.
 */
export const workspaceGuidelineProjects = pgTable(
  "workspace_guideline_projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspace_guideline_projects_org_project_key").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_workspace_guideline_projects_project").on(table.projectId),
  ],
);

/**
 * Attaches an org-wide uploaded guideline document to selected projects.
 * `is_global = true` means every project including future ones; `false` with
 * zero rows means no project (the upload default); `false` with rows means
 * only the listed projects. Only documents with a null project_id can be
 * attached.
 */
export const guidelineDocumentProjects = pgTable(
  "guideline_document_projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => guidelineDocuments.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("guideline_document_projects_document_project_key").on(
      table.documentId,
      table.projectId,
    ),
    index("idx_guideline_document_projects_org").on(table.organizationId),
    index("idx_guideline_document_projects_project").on(table.projectId),
  ],
);

/**
 * Stores uploaded guideline documents. Extraction and indexing run asynchronously
 * in the guideline ingest worker; `revisionId` identifies the content to index.
 *
 * `projectId` is deprecated and is not rewritten. New rows leave it NULL and
 * use `guideline_document_projects`. A stored project_id still applies only
 * to that project. `locale` is deprecated and is not copied into `locales`.
 * A non-empty `locales` array is the only locale match. An empty array with
 * a NULL locale means all locales; an empty array with `locale` set means
 * that locale only. `isGlobal` false with no assignment rows means no project
 * (the upload default). `isGlobal` true means every project. Existing rows
 * are not backfilled.
 */
export const guidelineDocuments = pgTable(
  "guideline_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** @deprecated Project-owned guidelines are retired; always NULL for new rows. */
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    /** @deprecated Use locales; NULL stays for unmigrated rows. */
    locale: text("locale"),
    /** Per-guideline BCP 47 locales. Empty with a NULL locale means all locales. */
    locales: text("locales").array().notNull().default([]),
    isGlobal: boolean("is_global").notNull().default(false),
    title: text("title").notNull(),
    storageLocationId: text("storage_location_id").notNull(),
    storageKey: text("storage_key").notNull(),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    content: text("content").notNull().default(""),
    truncated: boolean("truncated").notNull().default(false),
    revisionId: uuid("revision_id").notNull().defaultRandom(),
    version: integer("version").notNull().default(1),
    mandatory: boolean("mandatory").notNull().default(false),
    status: text("status").notNull().default("processing"),
    errorCode: text("error_code"),
    indexedRevisionId: uuid("indexed_revision_id"),
    enqueuedAt: timestamp("enqueued_at", { withTimezone: true }).notNull().defaultNow(),
    /** Times go-svc's sweep sent this file to the worker again; a new file starts at zero. */
    sweepAttempts: integer("sweep_attempts").notNull().default(0),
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
    index("idx_guideline_documents_org_project").on(table.organizationId, table.projectId),
    index("idx_guideline_documents_status_enqueued_at").on(table.status, table.enqueuedAt),
    check("guideline_documents_content_length_check", sql`char_length(${table.content}) <= 50000`),
    check("guideline_documents_title_length_check", sql`char_length(${table.title}) <= 200`),
    check(
      "guideline_documents_status_check",
      sql`${table.status} in ('processing', 'ready', 'failed')`,
    ),
    check("guideline_documents_version_check", sql`${table.version} >= 1`),
  ],
);

/**
 * The document in another tool that a guideline takes its text from, such as a Notion page. go-svc
 * reads it again on a schedule. Removing the row turns the guideline into an ordinary one.
 */
export const guidelineDocumentSources = pgTable(
  "guideline_document_sources",
  {
    documentId: uuid("document_id")
      .primaryKey()
      .references(() => guidelineDocuments.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    /** The provider's own id of the document. */
    externalId: text("external_id").notNull(),
    url: text("url").notNull(),
    /** The document's title when it was last read. The guideline follows it until someone renames it. */
    title: text("title").notNull(),
    /** Whose connected account reads the document. */
    connectedByWorkosUserId: text("connected_by_workos_user_id").notNull(),
    /** SHA-256 of the text that was last read, so that only a real change makes a new version. */
    contentHash: text("content_hash").notNull(),
    /** Some of the document could not be read, such as a block type the provider does not share. */
    incomplete: boolean("incomplete").notNull().default(false),
    /** The last time the document was read. */
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
    /** The last time a check started, whether or not it could read the document. */
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
    /** Why the document can't be read any more, until a check works again. */
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("guideline_document_sources_org_document_key").on(
      table.organizationId,
      table.provider,
      table.externalId,
    ),
    index("idx_guideline_document_sources_attempted_at").on(table.attemptedAt),
  ],
);
