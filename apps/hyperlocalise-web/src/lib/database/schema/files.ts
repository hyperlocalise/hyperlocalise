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

import {
  externalTmsProviderKindEnum,
  externalTmsResourceTypeEnum,
  repositorySourceFileIngestStateEnum,
  storedFileRoleEnum,
  storedFileSourceKindEnum,
} from "./enums";
import { organizations, users } from "./organizations";
import { organizationExternalTmsProviderCredentials } from "./providers";
import { projects } from "./projects";
import { interactions, workspaceAutomations } from "./agents";
import { jobs } from "./jobs";
import { organizationApiKeys } from "./integrations";
import type { RepositorySourceFileSegmentationSettings } from "@/lib/projects/files/source-file-segmentation-schema";
import type { RepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import type {
  SourceFileStringChanges,
  SourceFileSyncReport,
} from "@/lib/projects/files/source-file-sync-report";
import type { MessageFormat } from "@/lib/i18n/message-format";
import type { SegmentEdit } from "@/lib/projects/files/segment-edits";

export type { RepositorySourceFileSegmentationSettings } from "@/lib/projects/files/source-file-segmentation-schema";
export { defaultRepositorySourceFileSegmentationSettings } from "@/lib/projects/files/source-file-segmentation-schema";
export type { RepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
export { defaultRepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";

/**
 * Stores metadata for files kept in object storage, including tenant/project scope, source provenance, role, storage location, content metadata, hashes, and audit timestamps.
 */
export const storedFiles = pgTable(
  "stored_files",
  {
    // Stable file identifier used by jobs and interaction attachments.
    id: text("id").primaryKey(),
    // Tenant that owns this file.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Optional project scope. Null means the file is workspace-level.
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    // User who uploaded or generated the file, if known.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // How this file is used in the product.
    role: storedFileRoleEnum("role").notNull(),
    // Where the file came from.
    sourceKind: storedFileSourceKindEnum("source_kind").notNull(),
    // Interaction that introduced the file, if any.
    sourceInteractionId: uuid("source_interaction_id").references(() => interactions.id, {
      onDelete: "set null",
    }),
    // Job that produced the file, if any.
    sourceJobId: text("source_job_id").references(() => jobs.id, { onDelete: "set null" }),
    // Where the bytes live: "vercel_blob" for older files, otherwise a go-svc object storage
    // location id. go-svc reads, deletes and links files by this column.
    storageProvider: text("storage_provider").notNull(),
    // Provider-specific object key or pathname.
    storageKey: text("storage_key").notNull(),
    /**
     * @deprecated Do not read. Older Vercel Blob files keep their blob URL here; object storage
     * files hold `object://{location}/{key}`. Ask go-svc for a link instead
     * (`getStoredFileStore().downloadUrl`). The column stays so older rows keep working.
     */
    storageUrl: text("storage_url").notNull(),
    /**
     * @deprecated Do not read. Set only on older Vercel Blob files; null for object storage.
     * Ask go-svc for a short-lived link instead (`getStoredFileStore().downloadUrl`).
     */
    downloadUrl: text("download_url"),
    // Original or generated filename shown to users.
    filename: text("filename").notNull(),
    // MIME type captured at storage time.
    contentType: text("content_type").notNull(),
    // File size in bytes.
    byteSize: integer("byte_size").notNull(),
    // SHA-256 of the stored bytes for dedupe and audit checks.
    sha256: text("sha256").notNull(),
    // Provider entity tag, when available.
    etag: text("etag"),
    // Extensible provenance or adapter metadata.
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // When the file metadata record was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the file metadata last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("stored_files_storage_provider_key").on(table.storageProvider, table.storageKey),
    index("idx_stored_files_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_stored_files_project_created_at").on(table.projectId, table.createdAt),
    index("idx_stored_files_created_by_user_id").on(table.createdByUserId),
    index("idx_stored_files_source_interaction").on(table.sourceInteractionId),
    index("idx_stored_files_source_job").on(table.sourceJobId),
    index("idx_stored_files_org_role").on(table.organizationId, table.role),
  ],
);

/**
 * The text an AI model read from a scanned PDF, which has no text of its own. Saved so that every
 * ingest, job and download of the same scan uses the same strings, and the scan is read only once.
 * Look rows up by the workspace and the file's `sha256`: a copy of a scan, such as on another
 * branch, is a stored file of its own.
 */
export const scannedPdfTexts = pgTable(
  "scanned_pdf_texts",
  {
    storedFileId: text("stored_file_id")
      .primaryKey()
      .references(() => storedFiles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    sha256: text("sha256").notNull(),
    // The text blocks of each page, in reading order. A page without text has an empty list.
    pages: jsonb("pages").$type<string[][]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_scanned_pdf_texts_org_sha256").on(table.organizationId, table.sha256)],
);

/**
 * Files that go with a job for the people who do it to read, such as a brief or a layout. They are
 * not translated. One file can be on several jobs, such as every step of the work.
 */
export const jobReferenceFiles = pgTable(
  "job_reference_files",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    storedFileId: text("stored_file_id")
      .notNull()
      .references(() => storedFiles.id, { onDelete: "cascade" }),
    // Who added it. They may remove it again.
    addedByUserId: uuid("added_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.jobId, table.storedFileId] }),
    index("idx_job_reference_files_stored_file").on(table.storedFileId),
    index("idx_job_reference_files_organization").on(table.organizationId),
    index("idx_job_reference_files_added_by_user").on(table.addedByUserId),
  ],
);

/**
 * Stores source file paths tracked for repository-backed projects. Each row represents the stable file identity within a project.
 */
export const repositorySourceFiles = pgTable(
  "repository_source_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    sourcePath: text("source_path").notNull(),
    /**
     * Native version branch this file belongs to. Defaults to `main` so existing
     * uploads stay on the default branch without a backfill of application code.
     */
    branchName: text("branch_name").notNull().default("main"),
    segmentationSettings: jsonb("segmentation_settings")
      .$type<RepositorySourceFileSegmentationSettings>()
      .notNull()
      .default(sql`'{"enabled":false,"template":"default"}'::jsonb`),
    /**
     * Segments translators split or joined in the content editor, applied again on each ingest
     * so a new upload keeps them. See `lib/projects/files/segment-edits.ts`.
     */
    segmentEdits: jsonb("segment_edits")
      .$type<SegmentEdit[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Placeholder syntax used by validation: auto, icu, or i18next. */
    messageFormat: text("message_format").$type<MessageFormat>().notNull().default("auto"),
    /**
     * The file's own custom placeholder regular expressions, used by validation and the editor.
     * Null uses the project's `placeholder_patterns`; an empty list turns them off for this file.
     */
    placeholderPatterns: jsonb("placeholder_patterns").$type<string[]>(),
    /** Format-specific import filters applied on ingest. */
    importSettings: jsonb("import_settings")
      .$type<RepositorySourceFileImportSettings>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /**
     * A manager hid this file from the content editor's files panel for everyone on the project.
     * View → Show hidden files brings it back. Its strings stay as they are.
     */
    isHidden: boolean("is_hidden").notNull().default(false),
    reconciledSourceFileVersionId: uuid("reconciled_source_file_version_id").references(
      (): AnyPgColumn => repositorySourceFileVersions.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("repository_source_files_project_branch_path_key").on(
      table.projectId,
      table.branchName,
      table.sourcePath,
    ),
    index("idx_repository_source_files_org_project").on(table.organizationId, table.projectId),
    index("idx_repository_source_files_reconciled_version").on(table.reconciledSourceFileVersionId),
  ],
);

/**
 * Stores uploaded or generated versions of repository source files, linking tracked paths to stored file bytes, commits, upload actors, and workflow runs.
 */
export const repositorySourceFileVersions = pgTable(
  "repository_source_file_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    repositorySourceFileId: uuid("repository_source_file_id")
      .notNull()
      .references(() => repositorySourceFiles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    sourcePath: text("source_path").notNull(),
    storedFileId: text("stored_file_id")
      .notNull()
      .references(() => storedFiles.id, { onDelete: "cascade" }),
    sourceHash: text("source_hash"),
    /**
     * The repository's id for these bytes (git's blob id), when a content sync stored them. A
     * later sync whose listing shows the same id skips reading the file from the provider.
     */
    contentId: text("content_id"),
    commitSha: text("commit_sha"),
    workflowRunId: text("workflow_run_id"),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    uploadedByApiKeyId: uuid("uploaded_by_api_key_id").references(() => organizationApiKeys.id, {
      onDelete: "set null",
    }),
    uploadSurface: text("upload_surface"),
    // The uploader asked to keep approved translations approved for this version's source changes.
    keepApprovedTranslations: boolean("keep_approved_translations").notNull().default(false),
    /**
     * The uploader asked to delete the file's keys this version no longer has, with their
     * translations. Otherwise ingest hides them and shows them again when they come back. Reading
     * the version again after its file settings change only hides keys.
     */
    deleteMissingKeys: boolean("delete_missing_keys").notNull().default(false),
    ingestState: repositorySourceFileIngestStateEnum("ingest_state").notNull().default("pending"),
    ingestError: text("ingest_error"),
    ingestedAt: timestamp("ingested_at", { withTimezone: true }),
    ingestWorkflowRunId: text("ingest_workflow_run_id"),
    /**
     * When an already published version was put back to `pending` to be read again (new
     * segmentation settings, legacy Office keys). Null for a version that never published. The
     * stranded-ingest sweep measures its grace from here and enqueues such a version as a
     * re-ingest, so its upload automations do not run a second time.
     */
    reingestRequestedAt: timestamp("reingest_requested_at", { withTimezone: true }),
    /**
     * When a batch-mode Source upload trigger was told about this version, with the others of its
     * `workflowRunId`. Null until then, so a sweep can find batches still waiting.
     */
    automationBatchDispatchedAt: timestamp("automation_batch_dispatched_at", {
      withTimezone: true,
    }),
    /**
     * The claim that took this version to start its batch's runs. A claim's versions start their
     * runs together, under one key per workflow, so a retry of the claim starts nothing twice.
     */
    automationBatchClaimId: uuid("automation_batch_claim_id"),
    /** When the claim was taken; a claim older than its lease is retried by the next caller. */
    automationBatchClaimedAt: timestamp("automation_batch_claimed_at", { withTimezone: true }),
    /**
     * Set while the automations that start on upload wait for people to approve this version's
     * source text (`projects.sourceReviewRequired`). A sweep starts them and clears it once no
     * string of the file waits: `lib/projects/source-review/held-source-uploads.ts`.
     */
    sourceReviewHold: jsonb("source_review_hold").$type<{ targetAutomationId?: string }>(),
    /** What a repository sync's ingest could not settle on its own: see `SourceFileSyncReport`. */
    syncReport: jsonb("sync_report").$type<SourceFileSyncReport>(),
    /**
     * How many strings this version added, changed and removed when it was first read, for the
     * file's history. Null until then, and for versions from before they were counted.
     */
    stringChanges: jsonb("string_changes").$type<SourceFileStringChanges>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_repository_source_file_versions_stored_file").on(table.storedFileId),
    index("idx_repository_source_file_versions_file_created").on(
      table.repositorySourceFileId,
      table.createdAt,
    ),
    index("idx_repository_source_file_versions_project_path_created").on(
      table.projectId,
      table.sourcePath,
      table.createdAt,
    ),
    index("idx_repository_source_file_versions_workflow_run").on(table.workflowRunId),
    // Harmonia reads what is importing in the projects people have open, every second.
    index("idx_repository_source_file_versions_project_importing")
      .on(table.projectId)
      .where(sql`${table.ingestState} in ('pending', 'ingesting')`),
    // The sweep that enqueues ingest again for uploads whose enqueue was lost.
    index("idx_repository_source_file_versions_pending_created")
      .on(table.createdAt)
      .where(sql`${table.ingestState} = 'pending'`),
    // The sweep for batches still waiting to start their workflow runs reads recent versions
    // of a batch that no run was started for yet.
    index("idx_repository_source_file_versions_batch_waiting_created")
      .on(table.createdAt)
      .where(
        sql`${table.automationBatchDispatchedAt} is null and ${table.workflowRunId} is not null`,
      ),
    // The sweep for claims whose runs did not all start, outside the batches above: versions
    // stored on their own and late retries of old batches.
    index("idx_repository_source_file_versions_batch_claim_waiting")
      .on(table.automationBatchClaimedAt)
      .where(
        sql`${table.automationBatchDispatchedAt} is null and ${table.automationBatchClaimId} is not null`,
      ),
    // The sweep for uploads whose automations wait for the source text to be approved.
    index("idx_repository_source_file_versions_source_review_hold")
      .on(table.createdAt)
      .where(sql`${table.sourceReviewHold} is not null`),
    index("idx_repository_source_file_versions_api_key").on(table.uploadedByApiKeyId),
    index("idx_repository_source_file_versions_ingest_state").on(
      table.projectId,
      table.ingestState,
    ),
  ],
);

/**
 * Remembers the `Idempotency-Key` a public API client sent with a source file upload, so a retried
 * upload returns the version it already recorded instead of storing the file again.
 */
export const publicFileUploadIdempotencyKeys = pgTable(
  "public_file_upload_idempotency_keys",
  {
    // Keys are unique per workspace, whichever API key sent them.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // The client's key, as sent.
    key: text("key").notNull(),
    // SHA-256 of the upload's fields and file, so a reused key with a different upload is refused.
    requestHash: text("request_hash").notNull(),
    // The version the first upload recorded.
    repositorySourceFileVersionId: uuid("repository_source_file_version_id")
      .notNull()
      .references(() => repositorySourceFileVersions.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.key] }),
    index("idx_public_file_upload_idempotency_keys_version").on(
      table.repositorySourceFileVersionId,
    ),
  ],
);

/**
 * Stores provider-backed file or key resources discovered from external TMS projects, including provider identifiers, source path, locale readiness, linked stored file, and sync metadata.
 */
export const externalTmsFiles = pgTable(
  "external_tms_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    providerCredentialId: uuid("provider_credential_id").references(
      () => organizationExternalTmsProviderCredentials.id,
      { onDelete: "set null" },
    ),
    providerKind: externalTmsProviderKindEnum("provider_kind").notNull(),
    externalProjectId: text("external_project_id").notNull(),
    resourceType: externalTmsResourceTypeEnum("resource_type").notNull(),
    externalResourceId: text("external_resource_id").notNull(),
    sourcePath: text("source_path").notNull(),
    displayName: text("display_name").notNull(),
    format: text("format"),
    sourceLocale: text("source_locale"),
    targetLocales: jsonb("target_locales")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    sourceHash: text("source_hash"),
    revision: text("revision"),
    storedFileId: text("stored_file_id").references(() => storedFiles.id, {
      onDelete: "set null",
    }),
    externalUrl: text("external_url"),
    syncState: text("sync_state").notNull().default("pending"),
    localeReadiness: jsonb("locale_readiness")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    providerPayload: jsonb("provider_payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("external_tms_files_provider_resource_key").on(
      table.organizationId,
      table.providerKind,
      table.externalProjectId,
      table.resourceType,
      table.externalResourceId,
    ),
    index("idx_external_tms_files_org_project_path").on(
      table.organizationId,
      table.projectId,
      table.sourcePath,
    ),
    index("idx_external_tms_files_stored_file").on(table.storedFileId),
    index("idx_external_tms_files_sync_state").on(table.syncState),
  ],
);

/**
 * Stores captured versions of external TMS files so provider revisions can be linked to stored bytes and compared over time.
 */
export const externalTmsFileVersions = pgTable(
  "external_tms_file_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    externalTmsFileId: uuid("external_tms_file_id")
      .notNull()
      .references(() => externalTmsFiles.id, { onDelete: "cascade" }),
    sourcePath: text("source_path").notNull(),
    revision: text("revision"),
    sourceHash: text("source_hash"),
    storedFileId: text("stored_file_id").references(() => storedFiles.id, {
      onDelete: "set null",
    }),
    format: text("format"),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_external_tms_file_versions_file_captured").on(
      table.externalTmsFileId,
      table.capturedAt,
    ),
    index("idx_external_tms_file_versions_org_project_path").on(
      table.organizationId,
      table.projectId,
      table.sourcePath,
    ),
  ],
);

/**
 * Stores creator-uploaded knowledge files (PDF, markdown, and similar) scoped to a
 * workspace automation so the web-chat agent can recall their extracted text.
 */
export const workspaceAutomationKnowledgeFiles = pgTable(
  "workspace_automation_knowledge_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => workspaceAutomations.id, { onDelete: "cascade" }),
    storedFileId: text("stored_file_id")
      .notNull()
      .references(() => storedFiles.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    extractedText: text("extracted_text").notNull().default(""),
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
    uniqueIndex("workspace_automation_knowledge_files_stored_file_key").on(table.storedFileId),
    index("idx_workspace_automation_knowledge_files_automation").on(
      table.organizationId,
      table.automationId,
      table.createdAt,
    ),
  ],
);
