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
  bigint,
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

import {
  projectTranslationCommentTypeEnum,
  projectTranslationOriginEnum,
  projectTranslationProvenanceEnum,
  projectTranslationStatusEnum,
} from "./enums";
import { repositorySourceFileVersions, repositorySourceFiles } from "./files";
import { jobs } from "./jobs";
import { organizations, users } from "./organizations";
import { projects } from "./projects";
import { xid8 } from "./sync-changes";

/**
 * Stores source translation keys for native projects, optionally scoped to a repository file.
 */
export const projectTranslationKeys = pgTable(
  "project_translation_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    repositorySourceFileId: uuid("repository_source_file_id").references(
      () => repositorySourceFiles.id,
      { onDelete: "cascade" },
    ),
    key: text("key").notNull(),
    /** Native version branch; file-less keys use this when no source file is attached. */
    branchName: text("branch_name").notNull().default("main"),
    sourceText: text("source_text").notNull(),
    normalizedSourceText: text("normalized_source_text").notNull(),
    /**
     * When `sourceText` last changed; null while it is as first written. A database trigger sets
     * it. Review tasks finished before it read another source: see `delivery-requirement.ts`.
     */
    sourceTextChangedAt: timestamp("source_text_changed_at", { withTimezone: true }),
    /**
     * When a person approved the source text for translation, which a project may ask for
     * (`projects.sourceReviewRequired`). Null while nobody has. A database trigger clears it when
     * the source text changes, unless the same write approves the new text.
     */
    sourceApprovedAt: timestamp("source_approved_at", { withTimezone: true }),
    /** Who approved it. Null when it was already translated as the project started asking. */
    sourceApprovedByUserId: uuid("source_approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /**
     * The source text as last imported from a file. Null until an import writes it; then the
     * three-way rule in `upsertKeysFromEntries` can tell a platform edit from a repository edit.
     */
    importedSourceText: text("imported_source_text"),
    /**
     * On a version branch: the source text the branch and its parent last agreed on (at the
     * branch point, or the last sync from the parent). Null when no base was recorded: the key
     * was added on the branch, or the branch predates recording it.
     */
    branchBaseSourceText: text("branch_base_source_text"),
    context: text("context"),
    /**
     * When a person last set or removed the context note in the editor. Null while the note is the
     * file's own: an import then writes the file's note, and otherwise leaves the person's alone.
     */
    contextEditedAt: timestamp("context_edited_at", { withTimezone: true }),
    type: text("type"),
    /**
     * The CLDR category (`zero`, `one`, `two`, `few`, `many`, `other`) when the key is one form
     * of a plural message, such as an Android `<plurals>` item. Null for other keys.
     */
    pluralCategory: text("plural_category"),
    /**
     * The source file lacks this plural form; ingest added it for target locales that use it,
     * such as `few` for Polish from an English file. It applies only to locales where
     * `plural_category_used(plural_category, locale)` holds, so progress, the editor and
     * exports leave it out for the rest.
     */
    pluralTargetOnly: boolean("plural_target_only").notNull().default(false),
    maxLength: integer("max_length"),
    /**
     * The key's place in its file, from 1, as ingest last read it, so the editor shows strings in
     * reading order. Null for keys added outside a file and for formats that report no order;
     * those sort by key after the others.
     */
    position: integer("position"),
    /**
     * Words in the source text, as go-svc counts them for progress. Null until counted; a trigger
     * clears it when the source text changes, and progress reads fill it again.
     */
    sourceWordCount: integer("source_word_count"),
    /** Free labels such as a feature or request name; letters, digits, `_` and `-`. */
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Link to the design where the key appears, such as a Figma frame. */
    designUrl: text("design_url"),
    /**
     * Crowdin-style hidden string. Managers still see the key in CAT;
     * translation jobs skip it.
     */
    isHidden: boolean("is_hidden").notNull().default(false),
    /**
     * Set by a repository sync that found the key missing from the repository, and cleared when
     * the key returns, so a sync only unhides what a sync hid.
     */
    hiddenBySyncAt: timestamp("hidden_by_sync_at", { withTimezone: true }),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /**
     * The markup behind each inline-tag placeholder in the source text, by placeholder name (the
     * `\x1eHL…PH_…\x1f` marker without its delimiters), such as `<a href="/terms">`. Ingest
     * fills it for HTML files; bilingual exports show these tags instead of placeholder names.
     * Null when ingest did not record any.
     */
    inlineTags: jsonb("inline_tags").$type<Record<string, string>>(),
    sourceFileVersionId: uuid("source_file_version_id").references(
      () => repositorySourceFileVersions.id,
      { onDelete: "set null" },
    ),
    /**
     * The file version that added this string or last changed its source text. Unlike
     * `sourceFileVersionId`, an upload that leaves the string as it was does not move it.
     */
    sourceChangedVersionId: uuid("source_changed_version_id").references(
      () => repositorySourceFileVersions.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    /** Bumped by a database trigger on every update; clients use it as a base version. */
    version: bigint("version", { mode: "number" }).notNull().default(1),
  },
  (table) => [
    uniqueIndex("project_translation_keys_project_file_key").on(
      table.projectId,
      table.repositorySourceFileId,
      table.key,
    ),
    index("idx_project_translation_keys_org_project").on(table.organizationId, table.projectId),
    index("idx_project_translation_keys_project_branch").on(table.projectId, table.branchName),
    // The public API's lookups by key name, and its translation list, which reads the project's keys
    // in this order (public-api listTranslations). The unique key above starts with the file.
    index("idx_project_translation_keys_project_key").on(table.projectId, table.key, table.id),
    // A file's keys, and the editor queue's file order (go-svc editor-cat-queue,
    // translationKeysQueueOrderBy, OTA snapshots). It holds the whole `position, key, id` order so
    // a page reads its rows off the index: files whose format has no order keep `position` null,
    // and without `key, id` here every such key in the file would be sorted for each page.
    index("idx_project_translation_keys_file_position").on(
      table.repositorySourceFileId,
      table.position,
      table.key,
      table.id,
    ),
    index("idx_project_translation_keys_tags").using("gin", table.tags),
    // Editor search: key, source text and context joined by a unit separator. Queries must use the
    // same expression (project-translation-service, go-svc editor-cat-queue).
    index("idx_project_translation_keys_search_trgm").using(
      "gin",
      table.projectId,
      sql`normalize(${table.key} || chr(31) || ${table.sourceText} || chr(31) || coalesce(${table.context}, ''), NFC) gin_trgm_ops`,
    ),
    // The strings that repeat a string, which the editor marks on each page. The expression must be
    // GroupIdentitySQL in go-svc (internal/contenteditor), or its queries read the whole project.
    index("idx_project_translation_keys_identity").on(
      table.projectId,
      sql`md5(case when (coalesce(${table.metadata}->>'contentKind', '') in ('image_url','video_url')
        or ((trim(${table.sourceText}) like 'http://%' or trim(${table.sourceText}) like 'https://%')
          and split_part(split_part(lower(regexp_replace(trim(${table.sourceText}), '^https?://[^/?#]+', '', 'i')), '?', 1), '#', 1) ~ '\\.(png|jpe?g|webp|mp4)$'))
        then 'media:' || ${table.id}::text
        else 'text:' || ${table.sourceText} || case when strpos(${table.sourceText}, chr(30) || 'HLOXPH_') > 0 and ${table.inlineTags} is not null
          then chr(31) || ${table.inlineTags}::text else '' end end)`,
    ),
    index("idx_project_translation_keys_source_file_version")
      .on(table.sourceFileVersionId)
      .where(sql`${table.sourceFileVersionId} is not null`),
    // Deleting a person sets this to null.
    index("idx_project_translation_keys_source_approved_by")
      .on(table.sourceApprovedByUserId)
      .where(sql`${table.sourceApprovedByUserId} is not null`),
  ],
);

/**
 * Stores per-locale translations for native project keys with review workflow state.
 */
export const projectTranslations = pgTable(
  "project_translations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    translationKeyId: uuid("translation_key_id")
      .notNull()
      .references(() => projectTranslationKeys.id, { onDelete: "cascade" }),
    targetLocale: text("target_locale").notNull(),
    text: text("text").notNull().default(""),
    status: projectTranslationStatusEnum("status").notNull().default("draft"),
    provenance: projectTranslationProvenanceEnum("provenance").notNull().default("manual"),
    /** Machine or human authorship of `text`; see `projectTranslationOriginEnum`. */
    origin: projectTranslationOriginEnum("origin").notNull().default("unknown"),
    sourceJobId: text("source_job_id").references(() => jobs.id, { onDelete: "set null" }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    /**
     * The key's source text changed after this translation was written or approved. Source
     * writers set it; a database trigger clears it when the text changes or the translation is
     * approved again. OTA releases leave an outdated approved translation out only when the project
     * is `needs_review`; under `stay_approved` it keeps shipping, flagged in the editor.
     */
    sourceOutdated: boolean("source_outdated").notNull().default(false),
    /**
     * On a version branch: this translation as the branch and its parent last agreed on it (at
     * the branch point, or the last sync from the parent). Merge and sync compare both sides
     * with it, so only a side that changed is carried over. Null text: the translation did not
     * exist then. Null on keys whose `branchBaseSourceText` is null (no recorded base).
     */
    branchBaseText: text("branch_base_text"),
    branchBaseStatus: projectTranslationStatusEnum("branch_base_status"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    /** Bumped by a database trigger on every update; clients use it as a base version. */
    version: bigint("version", { mode: "number" }).notNull().default(1),
  },
  (table) => [
    uniqueIndex("project_translations_key_locale").on(table.translationKeyId, table.targetLocale),
    index("idx_project_translations_org_project").on(table.organizationId, table.projectId),
    index("idx_project_translations_status").on(table.projectId, table.status),
    // Editor search of the active locale's translations.
    index("idx_project_translations_text_trgm").using(
      "gin",
      table.projectId,
      table.targetLocale,
      sql`normalize(${table.text}, NFC) gin_trgm_ops`,
    ),
    // The sweep that tells people about approved strings whose source text changed
    // (`source-change-notifications.ts`) reads the recent ones of every project.
    index("idx_project_translations_source_changed")
      .on(table.updatedAt)
      .where(sql`${table.sourceOutdated} and ${table.status} = 'needs_review'`),
    index("idx_project_translations_source_job")
      .on(table.sourceJobId)
      .where(sql`${table.sourceJobId} is not null`),
  ],
);

/**
 * Append-only history of `project_translations`: one row per write that changed text or status.
 * Every writer records here (`project-translation-revisions.ts` in the web app,
 * `editor-cat-revisions.go` in go-svc), so a past version can be restored.
 */
export const projectTranslationRevisions = pgTable(
  "project_translation_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    translationId: uuid("translation_id")
      .notNull()
      .references(() => projectTranslations.id, { onDelete: "cascade" }),
    translationKeyId: uuid("translation_key_id")
      .notNull()
      .references(() => projectTranslationKeys.id, { onDelete: "cascade" }),
    targetLocale: text("target_locale").notNull(),
    text: text("text").notNull(),
    status: projectTranslationStatusEnum("status").notNull(),
    provenance: projectTranslationProvenanceEnum("provenance").notNull(),
    /** The translation's origin after this write. */
    origin: projectTranslationOriginEnum("origin").notNull().default("unknown"),
    sourceJobId: text("source_job_id").references(() => jobs.id, { onDelete: "set null" }),
    actorKind: text("actor_kind").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Groups revisions written together: a group save, a translation job (`job:<id>`), an undo. */
    operationId: text("operation_id"),
    restoredFromRevisionId: uuid("restored_from_revision_id").references(
      (): AnyPgColumn => projectTranslationRevisions.id,
      { onDelete: "set null" },
    ),
    /** QA checks run on this revision's text when it was written; null when none ran. */
    qaCheck:
      jsonb("qa_check").$type<import("@/lib/qa/revision-qa-check").TranslationRevisionQaCheck>(),
    /**
     * The writing transaction. The Harmonia feed matches it to the transaction's `sync_changes`
     * rows to say who made a change. Rows written before this column hold the migration's id.
     */
    txid: xid8("txid").default(sql`pg_current_xact_id()`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_project_translation_revisions_translation").on(
      table.translationId,
      table.createdAt.desc(),
    ),
    index("idx_project_translation_revisions_operation").on(
      table.organizationId,
      table.projectId,
      table.operationId,
    ),
    // Foreign keys that cascade or set null when a key, project, job or revision is deleted.
    index("idx_project_translation_revisions_translation_key").on(table.translationKeyId),
    index("idx_project_translation_revisions_project").on(table.projectId),
    index("idx_project_translation_revisions_source_job")
      .on(table.sourceJobId)
      .where(sql`${table.sourceJobId} is not null`),
    index("idx_project_translation_revisions_restored_from")
      .on(table.restoredFromRevisionId)
      .where(sql`${table.restoredFromRevisionId} is not null`),
  ],
);

/**
 * Stores CAT comments and review issues attached to native project translation keys.
 */
export const projectTranslationComments = pgTable(
  "project_translation_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** The commented string. Null for a comment on a whole file, such as an image or a video. */
    translationKeyId: uuid("translation_key_id").references(() => projectTranslationKeys.id, {
      onDelete: "cascade",
    }),
    /** The commented file, when the file is translated as a whole and has no strings. */
    repositorySourceFileId: uuid("repository_source_file_id").references(
      () => repositorySourceFiles.id,
      { onDelete: "cascade" },
    ),
    targetLocale: text("target_locale").notNull(),
    type: projectTranslationCommentTypeEnum("type").notNull().default("comment"),
    status: text("status"),
    text: text("text").notNull(),
    issueType: text("issue_type"),
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Replies point at the root comment of their thread. Threads are one level deep.
    parentId: uuid("parent_id"),
    mentionedUserIds: jsonb("mentioned_user_ids")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Set on a root comment when its thread is resolved; replies never carry it.
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** When its author last changed the text. `updatedAt` moves on resolving too. */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    /** Bumped by a database trigger on every update; clients use it as a base version. */
    version: bigint("version", { mode: "number" }).notNull().default(1),
  },
  (table) => [
    index("idx_project_translation_comments_org_project").on(table.organizationId, table.projectId),
    index("idx_project_translation_comments_key_locale").on(
      table.translationKeyId,
      table.targetLocale,
    ),
    index("idx_project_translation_comments_file_locale")
      .on(table.repositorySourceFileId, table.targetLocale)
      .where(sql`${table.repositorySourceFileId} is not null`),
    check(
      "project_translation_comments_string_or_file",
      sql`num_nonnulls(${table.translationKeyId}, ${table.repositorySourceFileId}) = 1`,
    ),
    index("idx_project_translation_comments_project").on(table.projectId),
    index("idx_project_translation_comments_parent").on(table.parentId),
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: "project_translation_comments_parent_id_fk",
    }).onDelete("cascade"),
  ],
);

/**
 * What someone chose for a string comment thread, by its root comment. Whoever writes in a thread or
 * is mentioned in it follows it without a row here: `following` is false for those who left it.
 */
export const projectTranslationCommentFollowers = pgTable(
  "project_translation_comment_followers",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => projectTranslationComments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    following: boolean("following").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.commentId, table.userId] }),
    index("idx_project_translation_comment_followers_user").on(table.userId),
  ],
);
