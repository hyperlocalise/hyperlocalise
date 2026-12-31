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
  bigint,
  boolean,
  check,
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

import { tsvector } from "./core";
import {
  assetStatusEnum,
  externalTmsMemoryCapabilityModeEnum,
  externalTmsProviderKindEnum,
  externalTmsTerminologyResourceTypeEnum,
  glossaryControlLevelEnum,
  glossarySyncStateEnum,
  glossaryTermProvenanceEnum,
  projectSourceEnum,
} from "./enums";
import { organizations, teams, users } from "./organizations";
import { organizationExternalTmsProviderCredentials } from "./providers";
import { projects } from "./projects";

export type GlossaryConceptLanguageDetails = {
  locale: string;
  userId: number | null;
  definition: string;
  note: string;
  createdAt: string | null;
  updatedAt: string | null;
};

/**
 * Stores reusable terminology libraries for an organization. A glossary can be native or provider-backed and captures locale coverage, provider sync metadata, and lifecycle state.
 */
export const glossaries = pgTable(
  "glossaries",
  {
    // Stable glossary identifier for reusable terminology libraries.
    id: uuid("id").defaultRandom().primaryKey(),
    // Tenant that owns this glossary library.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // User who created the glossary, if known.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Human-readable glossary name displayed in settings and attach flows.
    name: text("name").notNull(),
    // Optional operator-facing summary for the glossary.
    description: text("description").notNull().default(""),
    // Default source locale for native glossaries and provider-backed locale scoping.
    sourceLocale: text("source_locale").notNull(),
    // Native glossaries leave this null; matching uses concept-term locale. Retained for provider-backed rows and the unique index.
    targetLocale: text("target_locale"),
    // Lifecycle state for draft, active, and archived libraries.
    status: assetStatusEnum("status").notNull().default("active"),
    // Where this glossary originated from.
    source: projectSourceEnum("source").notNull().default("native"),
    // Org-wide vs team control. Team is Hyperlocalise-owned only.
    controlLevel: glossaryControlLevelEnum("control_level").notNull().default("org"),
    // Owning team for team-controlled native glossaries.
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "restrict" }),
    // Provider kind when sourced from external TMS.
    externalProviderKind: externalTmsProviderKindEnum("external_provider_kind"),
    // External provider credential backing this glossary.
    externalProviderCredentialId: uuid("external_provider_credential_id").references(
      () => organizationExternalTmsProviderCredentials.id,
      { onDelete: "set null" },
    ),
    // Provider project that scopes this glossary or term base.
    externalProjectId: text("external_project_id"),
    // Whether the synced resource is a glossary or term base.
    externalResourceType: externalTmsTerminologyResourceTypeEnum("external_resource_type"),
    // Stable glossary or term-base ID from the external TMS provider.
    externalGlossaryId: text("external_glossary_id"),
    // Locales covered by the synced terminology resource.
    localeCoverage: jsonb("locale_coverage")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Term count reported by the provider when available.
    termCount: integer("term_count"),
    // Sync lifecycle for provider-backed glossaries.
    syncState: glossarySyncStateEnum("sync_state"),
    // Provider-reported term capabilities such as import/export support.
    termCapabilities: jsonb("term_capabilities")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Optional direct glossary URL in provider UI.
    externalUrl: text("external_url"),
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
    // Matching default for new terms: also match plurals and inflected forms.
    defaultIncludeWordForms: boolean("default_include_word_forms").notNull().default(true),
    // Matching default for new terms: match letter case exactly.
    defaultCaseSensitive: boolean("default_case_sensitive").notNull().default(false),
    // Languages that need a preferred term before a concept counts as complete.
    requiredLocales: jsonb("required_locales")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Whether members who cannot edit the glossary may propose terms for review.
    allowProposals: boolean("allow_proposals").notNull().default(true),
    // The icon people picked: an icon or an emoji on a pastel color, as for a project. Null shows
    // one picked from the glossary ID.
    icon: jsonb("icon").$type<
      import("@/packages/projects/choosing-project-icons/project-icon").ProjectIcon
    >(),
    // Who last changed the glossary or its content. Null for provider syncs and older rows.
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // When the glossary was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the glossary or its content last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("glossaries_id_organization_id_key").on(table.id, table.organizationId),
    uniqueIndex("glossaries_org_provider_external_resource_key").on(
      table.organizationId,
      table.externalProviderKind,
      table.externalProjectId,
      table.externalResourceType,
      table.externalGlossaryId,
      table.sourceLocale,
      table.targetLocale,
    ),
    index("idx_glossaries_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_glossaries_org_updated_at").on(table.organizationId, table.updatedAt),
    index("idx_glossaries_org_locale_pair").on(
      table.organizationId,
      table.sourceLocale,
      table.targetLocale,
    ),
    index("idx_glossaries_created_by_user_id").on(table.createdByUserId),
    index("idx_glossaries_team_id").on(table.teamId),
    index("idx_glossaries_sync_state").on(table.syncState),
    check(
      "glossaries_team_control_is_native",
      sql`${table.controlLevel} <> 'team' OR ${table.source} = 'native'`,
    ),
    check(
      "glossaries_team_id_requires_team_control",
      sql`${table.teamId} IS NULL OR ${table.controlLevel} = 'team'`,
    ),
  ],
);

/**
 * Stores language-neutral native terminology concepts inside a glossary.
 */
export const glossaryConcepts = pgTable(
  "glossary_concepts",
  {
    // Stable concept identifier.
    id: uuid("id").defaultRandom().primaryKey(),
    // Parent glossary library that owns the concept.
    glossaryId: uuid("glossary_id")
      .notNull()
      .references(() => glossaries.id, { onDelete: "cascade" }),
    // Stable concept identifier from the external provider.
    externalKey: text("external_key"),
    // Provider user who created or last updated the concept.
    externalUserId: text("external_user_id"),
    // Primary source-language term mirrored by the source-locale term row.
    primaryTerm: text("primary_term").notNull(),
    // Optional domain or subject classification.
    subject: text("subject").notNull().default(""),
    // Optional language-neutral definition.
    definition: text("definition").notNull().default(""),
    // Whether the concept should be translated.
    translatable: boolean("translatable").notNull().default(true),
    // Optional translator-facing note.
    note: text("note").notNull().default(""),
    // Optional reference URL.
    url: text("url"),
    // Optional provider-native visual or figure reference.
    figure: text("figure"),
    // Per-language concept definitions and notes from the provider.
    languageDetails: jsonb("language_details")
      .$type<GlossaryConceptLanguageDetails[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Namespaced provider/custom metadata retained for interchange round-trips.
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Concept-level editorial state; term rows retain their own granular state.
    reviewStatus: text("review_status").notNull().default("approved"),
    version: integer("version").notNull().default(1),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    modifiedByUserId: uuid("modified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewReason: text("review_reason"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedByUserId: uuid("archived_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Provider timestamps retained independently from local audit timestamps.
    externalCreatedAt: timestamp("external_created_at", { withTimezone: true }),
    externalUpdatedAt: timestamp("external_updated_at", { withTimezone: true }),
    // When the concept was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the concept last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("glossary_concepts_glossary_external_key").on(table.glossaryId, table.externalKey),
    index("idx_glossary_concepts_glossary_created_at").on(table.glossaryId, table.createdAt),
    index("idx_glossary_concepts_glossary_updated_at_id").on(
      table.glossaryId,
      table.updatedAt,
      table.id,
    ),
    index("idx_glossary_concepts_glossary_archived_at").on(table.glossaryId, table.archivedAt),
    index("idx_glossary_concepts_created_by_user_id").on(table.createdByUserId),
    index("idx_glossary_concepts_reviewed_by_user_id").on(table.reviewedByUserId),
  ],
);

/**
 * Stores individual terminology entries inside a glossary, including native concept locale terms,
 * provenance, review status, metadata, and a lexical search vector.
 */
export const glossaryTerms = pgTable(
  "glossary_terms",
  {
    // Stable glossary term identifier.
    id: uuid("id").defaultRandom().primaryKey(),
    // Parent glossary library that owns the term.
    glossaryId: uuid("glossary_id")
      .notNull()
      .references(() => glossaries.id, { onDelete: "cascade" }),
    // Native concept parent. Null marks leftover term-based rows; native reads ignore those rows.
    conceptId: uuid("concept_id").references(() => glossaryConcepts.id, { onDelete: "cascade" }),
    // Canonical locale for native concept terms.
    locale: text("locale"),
    // Canonical native term used for matching and display.
    term: text("term"),
    // Deprecated term-based pair column. Still written because the column is NOT NULL. Do not query for native matching; use locale + term.
    sourceTerm: text("source_term").notNull(),
    // Deprecated term-based pair column. Still written because the column is NOT NULL. Do not query for native matching; use locale + term.
    targetTerm: text("target_term").notNull(),
    // Optional human-readable explanation for reviewers and prompts.
    description: text("description").notNull().default(""),
    // Optional term-specific usage note from the glossary provider.
    note: text("note").notNull().default(""),
    // Optional grammatical hint for the term.
    partOfSpeech: text("part_of_speech").notNull().default(""),
    // Optional grammatical gender for native concept terms.
    gender: text("gender"),
    // Optional curated term type for native concept terms.
    termType: text("term_type"),
    // Optional provider-native term URL.
    url: text("url"),
    // Optional provider-native lemma.
    lemma: text("lemma"),
    // Optional spoken form: the term spelled out the way speech should say it.
    pronunciation: text("pronunciation"),
    // Native concept term status.
    status: text("status").notNull().default("preferred"),
    // Whether source term matching should preserve case sensitivity.
    caseSensitive: boolean("case_sensitive").notNull().default(false),
    // Whether matching also accepts plurals and inflected forms of the term.
    includeWordForms: boolean("include_word_forms").notNull().default(true),
    // Whether the source term is explicitly forbidden in output.
    forbidden: boolean("forbidden").notNull().default(false),
    // Optional source label such as manual or sync.
    provenance: glossaryTermProvenanceEnum("provenance").notNull().default("manual"),
    // Review status for agent suggestions vs human-approved terms.
    reviewStatus: text("review_status").notNull().default("approved"),
    // Where a proposal came from: contributor, content_editor, or qa_check. Null for terms that
    // were never proposed by a person or a check, such as imported ones.
    proposalSource: text("proposal_source"),
    // The proposer's note on why the term is needed.
    proposalReason: text("proposal_reason"),
    version: integer("version").notNull().default(1),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    modifiedByUserId: uuid("modified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewReason: text("review_reason"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedByUserId: uuid("archived_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    importBatchId: uuid("import_batch_id"),
    // Extensible metadata for tags, domains, or import provenance.
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Generated Postgres full-text document from deprecated pair columns until a later schema pass. Native concordance searches term.
    // `to_tsvector` lowercases tokens, so callers must still post-filter case-sensitive terms.
    searchVector: tsvector("search_vector").generatedAlwaysAs(sql`
      setweight(to_tsvector('simple', coalesce(source_term, '')), 'A') ||
      setweight(to_tsvector('simple', coalesce(target_term, '')), 'B') ||
      setweight(to_tsvector('simple', coalesce(description, '')), 'C')
    `),
    // When the glossary term was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the glossary term last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_glossary_terms_glossary_source_term").on(table.glossaryId, table.sourceTerm),
    index("idx_glossary_terms_glossary_source_term_ci").on(
      table.glossaryId,
      sql`lower(${table.sourceTerm})`,
    ),
    uniqueIndex("glossary_terms_concept_locale_term_key")
      .on(table.conceptId, table.locale, table.term)
      .where(
        sql`${table.conceptId} is not null and ${table.locale} is not null and ${table.term} is not null`,
      ),
    index("idx_glossary_terms_glossary_created_at").on(table.glossaryId, table.createdAt),
    index("idx_glossary_terms_concept_locale").on(table.conceptId, table.locale),
    index("idx_glossary_terms_glossary_updated_at_id").on(
      table.glossaryId,
      table.updatedAt,
      table.id,
    ),
    index("idx_glossary_terms_review_status").on(table.glossaryId, table.reviewStatus),
    // The sweep that tells reviewers of proposals looks for recent ones in every workspace.
    index("idx_glossary_terms_proposed")
      .on(table.createdAt)
      .where(sql`${table.reviewStatus} = 'proposed' and ${table.archivedAt} is null`),
    index("idx_glossary_terms_provenance").on(table.glossaryId, table.provenance),
    index("idx_glossary_terms_created_by_user_id").on(table.glossaryId, table.createdByUserId),
    index("idx_glossary_terms_reviewed_by_user_id").on(table.glossaryId, table.reviewedByUserId),
    index("idx_glossary_terms_archived_at").on(table.glossaryId, table.archivedAt),
    index("idx_glossary_terms_search_vector").using("gin", table.searchVector),
  ],
);

/**
 * Who sees the people and projects behind a memory's entries: everyone, everyone in the workspace
 * but people in a vendor team, or only the people who manage memories.
 */
export type MemoryProvenanceVisibility = "everyone" | "workspace" | "managers";

/** Matches in `fallbackLocale` are suggested for strings in `locales` that have no match. */
export type MemoryLocaleFallback = {
  locales: string[];
  fallbackLocale: string;
  enabled: boolean;
};

/**
 * Stores reusable translation-memory libraries for an organization. Memories can be native or provider-backed and describe sync health, capabilities, locale coverage, and provider metadata.
 */
export const memories = pgTable(
  "memories",
  {
    // Stable remote cache container identifier.
    id: uuid("id").defaultRandom().primaryKey(),
    // Tenant that owns this TM library.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // User who created the TM, if known.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Human-readable name for UI and attach flows.
    name: text("name").notNull(),
    // Optional description of the TM source and intended usage.
    description: text("description").notNull().default(""),
    // Lifecycle state for the TM library.
    status: assetStatusEnum("status").notNull().default("active"),
    // Where this translation memory originated from.
    source: projectSourceEnum("source").notNull().default("native"),
    // Provider kind when sourced from external TMS.
    externalProviderKind: externalTmsProviderKindEnum("external_provider_kind"),
    // External provider credential backing this TM resource.
    externalProviderCredentialId: uuid("external_provider_credential_id").references(
      () => organizationExternalTmsProviderCredentials.id,
      { onDelete: "set null" },
    ),
    // Provider project that scopes this TM resource.
    externalProjectId: text("external_project_id"),
    // Stable translation memory ID from the external TMS provider.
    externalMemoryId: text("external_memory_id"),
    // Locales covered by the synced TM resource.
    localeCoverage: jsonb("locale_coverage")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Languages chosen for a native TM. Null when nobody chose them; entries may use others. The
    // source is fixed once the TM has entries.
    sourceLocale: text("source_locale"),
    targetLocales: jsonb("target_locales").$type<string[]>(),
    // Segment count reported by the provider when available.
    segmentCount: integer("segment_count"),
    // Sync lifecycle for provider-backed translation memories.
    syncState: glossarySyncStateEnum("sync_state"),
    // How segments can be accessed: live search, synced import, or reference-only.
    capabilityMode: externalTmsMemoryCapabilityModeEnum("capability_mode"),
    // Provider-reported segment capabilities such as search/import support.
    segmentCapabilities: jsonb("segment_capabilities")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Optional direct TM URL in provider UI.
    externalUrl: text("external_url"),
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
    // Lowest score the editor suggests a match of this memory at. 50 is the lowest match band.
    // Pre-translation has the project's own threshold and does not read this.
    suggestionMinScore: integer("suggestion_min_score").notNull().default(50),
    // Percentage points taken off a match from an entry that is not approved yet.
    draftPenalty: integer("draft_penalty").notNull().default(0),
    // Whether projects add to this memory by themselves: approved translations and job drafts of
    // the projects where it is Working, and automatic promotion where it is Master.
    autoAddFromProjects: boolean("auto_add_from_projects").notNull().default(true),
    // Who sees the people and projects behind this memory's entries. go-svc and the editor's
    // concordance leave them out for everyone else.
    provenanceVisibility: text("provenance_visibility")
      .$type<MemoryProvenanceVisibility>()
      .notNull()
      .default("workspace"),
    // Target languages the editor borrows matches from when a string has none in its own.
    localeFallbacks: jsonb("locale_fallbacks")
      .$type<MemoryLocaleFallback[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // When the TM was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When TM metadata last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("memories_id_organization_id_key").on(table.id, table.organizationId),
    uniqueIndex("memories_org_provider_external_memory_key").on(
      table.organizationId,
      table.externalProviderKind,
      table.externalProjectId,
      table.externalMemoryId,
    ),
    index("idx_memories_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_memories_created_by_user_id").on(table.createdByUserId),
    index("idx_memories_sync_state").on(table.syncState),
    check(
      "memories_suggestion_min_score_check",
      sql`${table.suggestionMinScore} between 50 and 100`,
    ),
    check(
      "memories_provenance_visibility_check",
      sql`${table.provenanceVisibility} in ('everyone', 'workspace', 'managers')`,
    ),
    check("memories_draft_penalty_check", sql`${table.draftPenalty} between 0 and 50`),
  ],
);

export type MemoryImportAttemptStatus =
  | "upload_pending"
  | "queued"
  | "running"
  | "preview_completed"
  | "completed"
  | "partially_successful"
  | "failed";

export type MemoryImportAttemptCounts = {
  totalRead: number;
  created: number;
  updated: number;
  variantCreated: number;
  skipped: number;
  warned: number;
  failed: number;
};

export type MemoryExportAttemptCounts = {
  entries: number;
};

export type MemoryInterchangeAttemptCounts = MemoryImportAttemptCounts | MemoryExportAttemptCounts;

/**
 * Append-only identity and canonical summary for a translation-memory import or export.
 * Only the running attempt may be finalized, and only once.
 */
export const memoryImportAttempts = pgTable(
  "memory_import_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    memoryId: uuid("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    operation: text("operation").$type<"import" | "export">().notNull().default("import"),
    status: text("status").$type<MemoryImportAttemptStatus>().notNull().default("running"),
    mode: text("mode").$type<"preview" | "apply" | "export">().notNull().default("apply"),
    format: text("format").$type<"csv" | "tmx" | "xliff" | "xlsx">().notNull(),
    options: jsonb("options")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    sourceFilename: text("source_filename"),
    sourceByteSize: integer("source_byte_size"),
    sourceSha256: text("source_sha256"),
    sourceObjectLocation: text("source_object_location"),
    sourceObjectKey: text("source_object_key"),
    resultObjectLocation: text("result_object_location"),
    resultObjectKey: text("result_object_key"),
    resultFilename: text("result_filename"),
    resultContentType: text("result_content_type"),
    counts: jsonb("counts").$type<MemoryInterchangeAttemptCounts>(),
    headerSrclang: text("header_srclang"),
    diagnosticsTruncated: boolean("diagnostics_truncated").notNull().default(false),
    diagnosticsAvailability: text("diagnostics_availability")
      .$type<"available" | "expired">()
      .notNull()
      .default("available"),
    diagnosticsExpiresAt: timestamp("diagnostics_expires_at", { withTimezone: true }),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    processingStartedAt: timestamp("processing_started_at", { withTimezone: true }),
    // The worker claims, sends and gives up runs by these. See internal/interchangeruns.
    queuedAt: timestamp("queued_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    sendAfter: timestamp("send_after", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_memory_import_attempts_memory_created_at_id").on(
      table.memoryId,
      table.createdAt,
      table.id,
    ),
    index("idx_memory_import_attempts_org_created_at").on(table.organizationId, table.createdAt),
    index("idx_memory_import_attempts_waiting")
      .on(table.sendAfter)
      .where(sql`${table.status} in ('queued', 'running')`),
  ],
);

/**
 * Bounded, content-safe unit or row diagnostics belonging to an import attempt.
 */
export const memoryImportAttemptDiagnostics = pgTable(
  "memory_import_attempt_diagnostics",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => memoryImportAttempts.id, { onDelete: "cascade" }),
    severity: text("severity").$type<"warning" | "error">().notNull(),
    code: text("code").notNull(),
    message: text("message").notNull(),
    unitIndex: integer("unit_index"),
    tuid: text("tuid"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_memory_import_attempt_diagnostics_attempt").on(table.attemptId, table.createdAt),
  ],
);

/**
 * Stores aligned source and target text examples inside a translation memory. Entries include normalized source text for dedupe and a full-text search vector for retrieval.
 */
export const memoryEntries = pgTable(
  "memory_entries",
  {
    // Stable TM entry identifier.
    id: uuid("id").defaultRandom().primaryKey(),
    // Parent TM container that owns the entry.
    memoryId: uuid("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    // Locale pair captured by this aligned translation example.
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    // Original source string stored for exact or fuzzy lookup.
    sourceText: text("source_text").notNull(),
    // Normalized source text used for deterministic uniqueness and search. Case is kept, so "US"
    // and "us" are separate units. Compute this with `normalizeTranslationMemorySourceText()`
    // (Go: `memoryinterchange.NormalizeSourceText`) so every write path dedupes identically.
    normalizedSourceText: text("normalized_source_text").notNull(),
    // Previously accepted translation for the source string.
    targetText: text("target_text").notNull(),
    // Optional quality hint for ranking entries, expressed as 0-100.
    matchScore: integer("match_score").notNull().default(100),
    // Optional source label such as import, manual, or sync.
    provenance: text("provenance").notNull().default("manual"),
    // Optional external identifier retained for later sync or dedupe.
    externalKey: text("external_key"),
    // Review status for agent suggestions vs human-approved entries.
    reviewStatus: text("review_status").notNull().default("approved"),
    // Optimistic-concurrency version. Incremented on every successful write, including upserts.
    version: integer("version").notNull().default(1),
    // User who created the entry, if known.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // User who last modified the entry, if known.
    modifiedByUserId: uuid("modified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // User who last reviewed the entry, if known.
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // When the entry was last reviewed.
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    // Shared identifier for entries written by one import request.
    importBatchId: uuid("import_batch_id"),
    // Extensible metadata for import payloads or audit tags.
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // The unit's context identity, part of its uniqueness key: an md5 of the string key
    // (`metadata.segmentKey`) and context note (`metadata.context`) it was translated under, or
    // '' when it has neither. One source text keeps a unit per context, so a homograph keeps
    // both translations and an in-context (101%) match can find its own.
    // Keep the expression in step with `memoryEntryContextKey()`
    // (`lib/translation/memory-entry-context.ts`) and `memoryinterchange.ContextKey` (Go).
    contextKey: text("context_key").notNull().generatedAlwaysAs(sql`case
      when coalesce(metadata->>'segmentKey', '') = '' and coalesce(metadata->>'context', '') = '' then ''
      else md5(coalesce(metadata->>'segmentKey', '') || chr(31) || coalesce(metadata->>'context', ''))
    end`),
    // Generated Postgres full-text document used for fast lexical TM retrieval.
    searchVector: tsvector("search_vector").generatedAlwaysAs(sql`
      setweight(to_tsvector('simple', coalesce(source_text, '')), 'A') ||
      setweight(to_tsvector('simple', coalesce(target_text, '')), 'B')
    `),
    // Explorer/management search document: source, target, identifiers, and string metadata.
    managementSearchVector: tsvector("management_search_vector").generatedAlwaysAs(sql`
      setweight(to_tsvector('simple', coalesce(source_text, '')), 'A') ||
      setweight(to_tsvector('simple', coalesce(target_text, '')), 'B') ||
      setweight(to_tsvector('simple', coalesce(external_key, '')), 'A') ||
      setweight(jsonb_to_tsvector('simple', coalesce(metadata, '{}'::jsonb), '["string"]'), 'C')
    `),
    // When the TM entry was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the TM entry last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    check(
      "memory_entries_match_score_check",
      sql`${table.matchScore} >= 0 AND ${table.matchScore} <= 100`,
    ),
    uniqueIndex("memory_entries_memory_locale_source_context_key").on(
      table.memoryId,
      table.sourceLocale,
      table.targetLocale,
      table.normalizedSourceText,
      table.contextKey,
    ),
    uniqueIndex("memory_entries_memory_external_key").on(table.memoryId, table.externalKey),
    index("idx_memory_entries_external_key").on(table.externalKey),
    // Every fuzzy lookup is scoped to the attached memories; leading with memory_id keeps a
    // common word from matching every workspace's entries before that filter applies.
    index("idx_memory_entries_memory_search_vector").using(
      "gin",
      table.memoryId,
      table.searchVector,
    ),
    // A page of the editor looks up 50 strings among the approved entries of one language, which can
    // be a small part of a memory: without them in the index, a common word matches every pending
    // entry and every other language first. `apps/go-svc/editor-cat-tm-best-matches.go` reads it.
    index("idx_memory_entries_approved_search_vector")
      .using("gin", table.memoryId, table.targetLocale, table.searchVector)
      .where(sql`${table.reviewStatus} = 'approved'`),
    index("idx_memory_entries_management_search_vector").using("gin", table.managementSearchVector),
    index("idx_memory_entries_memory_created_at_id").on(table.memoryId, table.createdAt, table.id),
    index("idx_memory_entries_memory_updated_at_id").on(table.memoryId, table.updatedAt, table.id),
    index("idx_memory_entries_memory_review_status").on(table.memoryId, table.reviewStatus),
    // Counts translations equal to their source for the review summary, without reading every entry.
    index("idx_memory_entries_memory_same_as_source")
      .on(table.memoryId)
      .where(sql`${table.sourceText} = ${table.targetText}`),
    index("idx_memory_entries_memory_provenance").on(table.memoryId, table.provenance),
    index("idx_memory_entries_memory_created_by").on(table.memoryId, table.createdByUserId),
    index("idx_memory_entries_memory_import_batch").on(table.memoryId, table.importBatchId),
    index("idx_memory_entries_memory_normalized_source").on(
      table.memoryId,
      table.sourceLocale,
      table.normalizedSourceText,
    ),
    // Finds the entries with a string's translation, for the unedited match check. A translation can
    // be too long for an index, so it holds the hash.
    index("idx_memory_entries_memory_target_md5").on(table.memoryId, sql`md5(${table.targetText})`),
  ],
);

export type MemoryEntryEventType =
  | "created"
  | "updated"
  | "reviewed"
  | "imported"
  | "synced"
  | "deleted";
export type MemoryEntryEventActorKind = "user" | "import" | "provider" | "system";

/**
 * Append-only audit timeline for translation-memory entries. Events store field names
 * and identifiers only — never raw source or target text.
 */
export const memoryEntryEvents = pgTable(
  "memory_entry_events",
  {
    // Stable audit event identifier.
    id: uuid("id").defaultRandom().primaryKey(),
    // Entry this event belongs to. Not a foreign key: the timeline outlives a deleted entry,
    // so a delete stays audited.
    memoryEntryId: uuid("memory_entry_id").notNull(),
    // Parent TM container, denormalized for scoped queries.
    memoryId: uuid("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    // Canonical safe-write lifecycle event.
    eventType: text("event_type").$type<MemoryEntryEventType>().notNull(),
    // How the actor is attributed: user, import batch, provider, or system.
    actorKind: text("actor_kind").$type<MemoryEntryEventActorKind>().notNull(),
    // User who performed the change, when the actor is a workspace member.
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Entry version after this event was applied.
    version: integer("version").notNull(),
    // Changed field names only. Do not store raw linguistic content.
    changedFields: jsonb("changed_fields")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Safe identifiers such as importBatchId, provider, or reviewStatus.
    attributes: jsonb("attributes")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // When the event occurred.
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_memory_entry_events_entry_occurred_at").on(
      table.memoryEntryId,
      table.occurredAt,
      table.id,
    ),
    index("idx_memory_entry_events_memory_occurred_at").on(table.memoryId, table.occurredAt),
  ],
);

/**
 * The texts an entry had before they changed, one row per replaced version, so a person can see a
 * change and go back. The trigger `memory_entries_keep_version` on `memory_entries` writes the rows,
 * whoever changes the entry. They are deleted with the entry, unlike its events.
 */
export const memoryEntryVersions = pgTable(
  "memory_entry_versions",
  {
    memoryEntryId: uuid("memory_entry_id")
      .notNull()
      .references(() => memoryEntries.id, { onDelete: "cascade" }),
    // The last version of the entry that had these texts.
    version: integer("version").notNull(),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    sourceText: text("source_text").notNull(),
    targetText: text("target_text").notNull(),
    // When the next version replaced it.
    replacedAt: timestamp("replaced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.memoryEntryId, table.version] })],
);

/**
 * Texts whose different translations somebody looked at and kept, so that the clean up of a memory
 * does not ask again. A text comes back when its translations change, because the hash then differs.
 * go-svc writes it (`apps/go-svc/memory-differing-translations.go`).
 */
export const memoryKeptTranslations = pgTable(
  "memory_kept_translations",
  {
    memoryId: uuid("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    sourceLocale: text("source_locale").notNull(),
    targetLocale: text("target_locale").notNull(),
    // MD5 of the entries' normalized source text, which can be too long for an index.
    sourceHash: text("source_hash").notNull(),
    // MD5 of the different translations that were kept.
    translationsHash: text("translations_hash").notNull(),
    keptByUserId: uuid("kept_by_user_id").references(() => users.id, { onDelete: "set null" }),
    keptAt: timestamp("kept_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.memoryId, table.sourceLocale, table.targetLocale, table.sourceHash],
    }),
    index("idx_memory_kept_translations_kept_by").on(table.keptByUserId),
  ],
);

/**
 * How often an entry was suggested. It is apart from `memory_entries` so that counting never
 * touches the entry's version, search documents or row lock. go-svc and the file translation job
 * write it in batches (Go: `internal/memoryusage`). An entry without a row was not suggested since
 * counting began, which is the earliest `first_suggested_at` of the table.
 */
export const memoryEntryUsage = pgTable(
  "memory_entry_usage",
  {
    memoryEntryId: uuid("memory_entry_id")
      .primaryKey()
      .references(() => memoryEntries.id, { onDelete: "cascade" }),
    suggestedCount: bigint("suggested_count", { mode: "number" }).notNull(),
    firstSuggestedAt: timestamp("first_suggested_at", { withTimezone: true }).notNull(),
    lastSuggestedAt: timestamp("last_suggested_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("idx_memory_entry_usage_first_suggested_at").on(table.firstSuggestedAt)],
);

/**
 * Attaches glossary libraries to projects with priority ordering so runtime context assembly can load the right terminology for a project.
 */
export const projectGlossaries = pgTable(
  "project_glossaries",
  {
    // Stable identifier for a project-to-glossary attachment.
    id: uuid("id").defaultRandom().primaryKey(),
    // Tenant shared by the project and attached glossary.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Project receiving the reusable glossary library.
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Attached glossary library.
    glossaryId: uuid("glossary_id")
      .notNull()
      .references(() => glossaries.id, { onDelete: "cascade" }),
    // Lower values can be loaded earlier during runtime assembly.
    priority: integer("priority").notNull().default(0),
    // When the attachment was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the attachment last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_glossaries_project_glossary_key").on(table.projectId, table.glossaryId),
    index("idx_project_glossaries_org").on(table.organizationId),
    index("idx_project_glossaries_project_priority").on(table.projectId, table.priority),
    index("idx_project_glossaries_glossary_id").on(table.glossaryId),
  ],
);

/**
 * Attaches translation-memory libraries to projects with priority ordering so runtime retrieval can search the right memory sources first.
 */
export const projectMemories = pgTable(
  "project_memories",
  {
    // Stable identifier for a project-to-TM attachment.
    id: uuid("id").defaultRandom().primaryKey(),
    // Tenant shared by the project and attached TM.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Project receiving the reusable TM library.
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Attached remote cache library.
    memoryId: uuid("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    // Lower values can be searched earlier at runtime.
    priority: integer("priority").notNull().default(0),
    // Whether approved translations and job drafts are written to this memory (HL-1158). A
    // read-only attachment is only searched, so one project's work does not land in a shared
    // memory unless the project chose it.
    writable: boolean("writable").notNull().default(false),
    // Makes the attachment the project's Master TM: it is never written while work is in
    // progress, and receives the project's approved translations only when they are promoted.
    // 'auto' promotes when a task chain finishes, 'manual' only on request, 'none' is a Working
    // (writable) or Reference (read-only) attachment. A Master TM is never writable.
    masterPromotion: text("master_promotion").notNull().default("none"),
    // Percentage points taken off the score of this memory's matches in this project, for a memory
    // the project trusts less. 0 leaves scores as they are. A match with a penalty never counts as
    // exact, so it is never confirmed or locked by itself.
    matchPenalty: integer("match_penalty").notNull().default(0),
    // When the attachment was first created.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When the attachment last changed.
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_memories_project_memory_key").on(table.projectId, table.memoryId),
    index("idx_project_memories_org").on(table.organizationId),
    index("idx_project_memories_project_priority").on(table.projectId, table.priority),
    index("idx_project_memories_memory_id").on(table.memoryId),
    check(
      "project_memories_master_promotion_check",
      sql`${table.masterPromotion} in ('none', 'manual', 'auto')`,
    ),
    check(
      "project_memories_master_not_writable",
      sql`not (${table.masterPromotion} <> 'none' and ${table.writable})`,
    ),
    check("project_memories_match_penalty_check", sql`${table.matchPenalty} between 0 and 50`),
  ],
);
