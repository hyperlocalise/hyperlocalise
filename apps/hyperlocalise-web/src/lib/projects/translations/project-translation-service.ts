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
import { and, count, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";
import type {
  ProjectFileContentEditorQueueFilter,
  ProjectFileContentEditorQueueSort,
} from "@/lib/projects/content-editor/queue-filter-schema";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import {
  changedSinceSyncSql,
  nativeQueueFilterCondition,
} from "@/lib/projects/content-editor/native-content-editor-queue-filter";
import { db, schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import {
  SYNC_CHANGES_RESET_THRESHOLD,
  tagSyncChanges,
  userOrSystemSyncActor,
  type SyncChangeActor,
} from "@/lib/sync/sync-changes";
import type { SourceFileSyncClash } from "@/lib/projects/files/source-file-sync-report";
import {
  MAX_SKIPPED_IMPORT_KEYS,
  shortSkippedImportKey,
  type SkippedImportKeys,
  type TranslationImportSkipReason,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import {
  queueCollationNames,
  queueSortAlphabet,
  translationKeysQueueOrderBy,
} from "@/lib/projects/translations/project-translation-queue-order";
import { translationOriginOnConflict } from "@/lib/projects/translations/translation-origin";
import {
  alreadySaved,
  changedSinceJobStarted,
  findTranslationSnapshot,
  holdsJobText,
} from "@/lib/projects/translations/project-translation-job-guard";
import {
  listLockedSegments,
  dateUndoneTranslations,
  loadJobStartedAt,
  lockedSegmentId,
  projectTranslationRevisionColumns,
  recordProjectTranslationRevisions,
  translationSegmentNotLocked,
  writeProjectTranslations,
  type ProjectTranslationRevisionSource,
  type ProjectTranslationSnapshots,
  type TranslationRevisionActor,
} from "@/lib/projects/translations/project-translation-revisions";
import { enqueueFileJobAgentTranslationActivities } from "@/lib/activity-log/file-segment-events";
import { shouldRetrySameAsSourcePrefill } from "@/lib/projects/translations/should-retry-same-as-source-prefill";
import { shouldPrefillTranslation } from "@/lib/projects/translations/translation-prefill";
import { inlineTagsMatch } from "@/lib/projects/translations/inline-tag-match";
import { isEditedSegmentKey } from "@/lib/projects/files/segment-edits";
import { isPluginDocumentSourcePath } from "@/lib/projects/files/plugin-document-source-path";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { effectivePlaceholderPatternsSql } from "@/lib/projects/files/effective-placeholder-patterns";
import { allowedStrayText } from "@/lib/qa/allowed-stray-text";
import {
  findMustFixViolations,
  onlyCharacterLimit,
  serverMustFixCheckTypes,
} from "@/lib/qa/qa-must-fix-check";
import { foldTranslationSourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";
import { isMachineTranslationProvider } from "@/lib/providers/shared/model-preferences";
import {
  generationModelForLocale,
  parseGenerationProvenance,
} from "@/lib/translation/generation-provenance";
import { writeApprovedTranslationsToProjectMemoriesSafely } from "@/lib/memory/write-approved-project-translations";
import {
  awaitsSourceReviewSql,
  listKeysAwaitingSourceReview,
} from "@/lib/projects/source-review/source-review";
import {
  findDeliverableTranslationIds,
  loadProjectDeliveryRequirement,
} from "@/lib/projects/delivery/delivery-requirement";

type ProjectKeysScopeInput = {
  organizationId: string;
  projectId: string;
  sourcePaths?: readonly string[] | null;
  branchName?: string | null;
};

const maxKeysPerImport = 5_000;
const prefillKeysPageSize = maxKeysPerImport;
const PSEUDO_TRANSLATE_TIMEOUT_MS = 30_000;
/** Keep parameterized inserts and `inArray` lookups under Postgres's 65,535-bind limit. */
export const PROJECT_TRANSLATION_WRITE_BATCH_SIZE = 500;

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  const chunkSize = Math.max(size, 1);
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }
  return chunks;
}

/**
 * Strings a job write added or changed, by translation key. Approved translations the job
 * left alone, and rewrites to the same text and status, are not changes.
 */
function agentTranslationChanges(
  before: ProjectTranslationSnapshots,
  saved: readonly ProjectTranslationRevisionSource[],
): Array<{ change: "added" | "updated"; segmentId: string }> {
  return saved.flatMap((row): Array<{ change: "added" | "updated"; segmentId: string }> => {
    const previous = before.get(row.id);
    if (!previous) {
      return [{ change: "added", segmentId: row.translationKeyId }];
    }
    if (previous.text === row.text && previous.status === row.status) {
      return [];
    }
    return [{ change: "updated", segmentId: row.translationKeyId }];
  });
}

export function excludeMarkdownCalloutFenceKeys() {
  return sql`(
    (
      ${schema.projectTranslationKeys.key} not like 'md.%'
      and ${schema.projectTranslationKeys.key} not like 'frontmatter/%'
    )
    or (
      trim(${schema.projectTranslationKeys.sourceText}) <> ':::'
      and trim(${schema.projectTranslationKeys.sourceText}) not like ':::callout%'
    )
  )`;
}

/** Leaves out the strings that a sync or an upload dropped, unless hidden strings are asked for. */
function withoutSyncHiddenKeys(input: {
  queueFilter?: ProjectFileContentEditorQueueFilter;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
}) {
  const { hiddenBySyncAt, isHidden } = schema.projectTranslationKeys;
  const showsHidden =
    input.queueFilter === "hidden" || input.advancedFilter?.visibility === "hidden";
  if (!showsHidden) return sql`${hiddenBySyncAt} is null`;
  // Beside hidden strings, `any` shows strings that match another filter.
  return input.advancedFilter?.match === "any" && !input.advancedFilter.jobId
    ? sql`(${hiddenBySyncAt} is null or ${isHidden})`
    : undefined;
}

function translationKeysFileConditions(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  queueFilter?: ProjectFileContentEditorQueueFilter;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
  /** Keep strings an upload dropped (hidden by a sync), for callers that compare whole files. */
  includeSyncHidden?: boolean;
}) {
  return and(
    eq(schema.projectTranslationKeys.organizationId, input.organizationId),
    eq(schema.projectTranslationKeys.projectId, input.projectId),
    eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
    input.includeSyncHidden ? undefined : withoutSyncHiddenKeys(input),
    excludeMarkdownCalloutFenceKeys(),
  );
}

function translationKeysProjectConditions(
  input: ProjectKeysScopeInput & {
    queueFilter?: ProjectFileContentEditorQueueFilter;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
  },
) {
  return and(
    eq(schema.projectTranslationKeys.organizationId, input.organizationId),
    eq(schema.projectTranslationKeys.projectId, input.projectId),
    eq(schema.projectTranslationKeys.branchName, input.branchName?.trim() || "main"),
    withoutSyncHiddenKeys(input),
    excludeMarkdownCalloutFenceKeys(),
  );
}

function translationKeysSourcePathFilter(sourcePaths: readonly string[] | null | undefined) {
  if (!sourcePaths || sourcePaths.length === 0) {
    return undefined;
  }

  return inArray(schema.repositorySourceFiles.sourcePath, [...sourcePaths]);
}

const TRIGRAM_SEARCH_MIN_CHARACTERS = 3;
const SEARCH_TEXT_SEPARATOR = String.fromCharCode(31);
/**
 * A key's key, source text and context joined by a unit separator, as the trigram index
 * `idx_project_translation_keys_search_trgm` stores it (alias `s`). The query must match the index
 * expression exactly for the index to be used; go-svc's CAT queue uses the same text.
 */
const TRANSLATION_KEY_SEARCH_TEXT_SQL =
  "normalize(s.key || chr(31) || s.source_text || chr(31) || coalesce(s.context, ''), NFC)";

function escapeIlikePattern(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

type TranslationKeysSearch = {
  search?: string;
  organizationId: string;
  projectId: string;
  targetLocale?: string;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
};

function translationKeysSearchCondition(input: TranslationKeysSearch) {
  const contains = translationKeysContainCondition(input);
  return contains && input.advancedFilter?.wholeWord
    ? and(contains, translationKeysWholeWordCondition(input))
    : contains;
}

/**
 * Leaves out a search that is only found inside longer words. Letters, digits and underscores make
 * a word, as in go-svc's `editorCatIsWholeWord`.
 */
function translationKeysWholeWordCondition(input: TranslationKeysSearch) {
  const query = (input.search ?? "").trim().normalize("NFC");
  const escaped = query.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  const word = `(?<![[:alnum:]_])${escaped}(?![[:alnum:]_])`;
  const keys = schema.projectTranslationKeys;
  const translations = schema.projectTranslations;
  return or(
    sql`normalize(${keys.key}, NFC) ~* ${word}`,
    sql`normalize(${keys.sourceText}, NFC) ~* ${word}`,
    sql`normalize(${keys.context}, NFC) ~* ${word}`,
    input.targetLocale
      ? sql`exists (
          select 1
          from ${translations}
          where ${translations.translationKeyId} = ${keys.id}
            and ${translations.organizationId} = ${input.organizationId}
            and ${translations.projectId} = ${input.projectId}
            and ${translations.targetLocale} = ${input.targetLocale}
            and normalize(${translations.text}, NFC) ~* ${word}
        )`
      : undefined,
  );
}

function translationKeysContainCondition(input: TranslationKeysSearch) {
  // NFC on both sides so combining accents match the same letters stored precomposed.
  const query = input.search?.trim().normalize("NFC");
  if (!query) {
    return undefined;
  }

  const pattern = `%${escapeIlikePattern(query)}%`;

  // Three characters or more can use the trigram indexes: match ids from the keys' search text and,
  // for the active CAT locale, the translations, then filter the outer query by those ids. Shorter
  // queries have no trigrams, so they keep the direct filter, which is faster for them.
  if (Array.from(query).length >= TRIGRAM_SEARCH_MIN_CHARACTERS) {
    const searchPattern = `%${escapeIlikePattern(query.replaceAll(SEARCH_TEXT_SEPARATOR, ""))}%`;
    const translationMatch = input.targetLocale
      ? sql`
        union all
        select t.translation_key_id
        from ${schema.projectTranslations} t
        where t.project_id = ${input.projectId}
          and t.organization_id = ${input.organizationId}
          and t.target_locale = ${input.targetLocale}
          and normalize(t.text, NFC) ilike ${searchPattern}`
      : sql``;
    return sql`${schema.projectTranslationKeys.id} in (
      select s.id
      from ${schema.projectTranslationKeys} s
      where s.project_id = ${input.projectId}
        and s.organization_id = ${input.organizationId}
        and ${sql.raw(TRANSLATION_KEY_SEARCH_TEXT_SQL)} ilike ${searchPattern}
      ${translationMatch}
    )`;
  }

  const keySourceOrContext = or(
    sql`normalize(${schema.projectTranslationKeys.key}, NFC) ilike ${pattern}`,
    sql`normalize(${schema.projectTranslationKeys.sourceText}, NFC) ilike ${pattern}`,
    sql`normalize(${schema.projectTranslationKeys.context}, NFC) ilike ${pattern}`,
  );

  if (!input.targetLocale) {
    return keySourceOrContext;
  }

  // Also match target translation text for the active CAT locale so translators
  // can find segments by the content they see in either column.
  const targetTextMatch = sql`exists (
    select 1
    from ${schema.projectTranslations}
    where ${schema.projectTranslations.translationKeyId} = ${schema.projectTranslationKeys.id}
      and ${schema.projectTranslations.organizationId} = ${input.organizationId}
      and ${schema.projectTranslations.projectId} = ${input.projectId}
      and ${schema.projectTranslations.targetLocale} = ${input.targetLocale}
      and normalize(${schema.projectTranslations.text}, NFC) ilike ${pattern}
  )`;

  return or(keySourceOrContext, targetTextMatch);
}

function translationKeysQueueFilterCondition(input: {
  organizationId: string;
  projectId: string;
  targetLocale?: string;
  queueFilter?: ProjectFileContentEditorQueueFilter;
  queueFilterQualifier?: string;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
  /** The branch of the listed strings; their file's branch when they are one file's. */
  branchName?: string | null;
  repositorySourceFileId?: string;
}) {
  const branch = input.repositorySourceFileId
    ? sql`(select branch_name from repository_source_files where id = ${input.repositorySourceFileId})`
    : resolvedProjectBranchName(input.branchName);
  if (!input.targetLocale) {
    // These are flags of the source string, independent of the CAT locale.
    switch (input.queueFilter) {
      case "hidden":
        return eq(schema.projectTranslationKeys.isHidden, true);
      case "not_hidden":
        return eq(schema.projectTranslationKeys.isHidden, false);
      case "source_review":
        return awaitsSourceReviewSql();
      case "changed_since_sync":
        return and(
          changedSinceSyncSql({ ...input, branch }),
          eq(schema.projectTranslationKeys.isHidden, false),
        );
      default:
        return undefined;
    }
  }

  return nativeQueueFilterCondition({
    organizationId: input.organizationId,
    projectId: input.projectId,
    targetLocale: input.targetLocale,
    queueFilter: input.queueFilter,
    queueFilterQualifier: input.queueFilterQualifier,
    advancedFilter: input.advancedFilter,
    branch,
    repositorySourceFileId: input.repositorySourceFileId,
  });
}

/**
 * Flags the translations of keys whose source text changed as outdated, so reviewers can find
 * them and approved-only exports leave them out. A database trigger clears the flag when a
 * translation's text changes or it is approved again. Pass the transaction that changed the
 * source.
 */
async function markTranslationsSourceOutdated(
  database: DatabaseClient,
  input: { organizationId: string; projectId: string; translationKeyIds: string[] },
) {
  for (const keyIds of chunkItems(input.translationKeyIds, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
    await database
      .update(schema.projectTranslations)
      .set({ sourceOutdated: true })
      .where(
        and(
          eq(schema.projectTranslations.organizationId, input.organizationId),
          eq(schema.projectTranslations.projectId, input.projectId),
          inArray(schema.projectTranslations.translationKeyId, keyIds),
          eq(schema.projectTranslations.sourceOutdated, false),
          sql`${schema.projectTranslations.text} <> ''`,
        ),
      );
  }
}

/**
 * Moves the approved translations of keys whose source text changed back to `needs_review`,
 * keeping their text, so out-of-date text is not delivered as reviewed. Records a revision for
 * each. A locked translation stays approved: a lock refuses status changes, so it could not be
 * approved again without unlocking. Pass the transaction that changed the source.
 */
async function sendApprovedTranslationsToReview(
  database: DatabaseClient,
  input: {
    organizationId: string;
    projectId: string;
    translationKeyIds: string[];
    actor: SyncChangeActor;
  },
) {
  const approved: Array<{ id: string; translationKeyId: string; targetLocale: string }> = [];
  for (const keyIds of chunkItems(input.translationKeyIds, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
    approved.push(
      ...(await database
        .select({
          id: schema.projectTranslations.id,
          translationKeyId: schema.projectTranslations.translationKeyId,
          targetLocale: schema.projectTranslations.targetLocale,
        })
        .from(schema.projectTranslations)
        .where(
          and(
            eq(schema.projectTranslations.organizationId, input.organizationId),
            eq(schema.projectTranslations.projectId, input.projectId),
            inArray(schema.projectTranslations.translationKeyId, keyIds),
            eq(schema.projectTranslations.status, "approved"),
            translationSegmentNotLocked(),
          ),
        )
        // Keeps each batch to few keys, since a batch snapshots its keys in every locale.
        .orderBy(schema.projectTranslations.translationKeyId)),
    );
  }
  // Batches by translation, not key: one key can have a translation in every target locale.
  for (const batch of chunkItems(approved, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
    await writeProjectTranslations(
      database,
      {
        organizationId: input.organizationId,
        translationKeyIds: batch.map((row) => row.translationKeyId),
        targetLocales: batch.map((row) => row.targetLocale),
        actor: input.actor,
      },
      async (tx, before) => {
        const saved = await tx
          .update(schema.projectTranslations)
          // Flagged outdated in the same write, so each translation changes once.
          .set({
            status: "needs_review",
            reviewedByUserId: null,
            reviewedAt: null,
            sourceOutdated: true,
          })
          .where(
            and(
              inArray(
                schema.projectTranslations.id,
                batch.map((row) => row.id),
              ),
              eq(schema.projectTranslations.status, "approved"),
            ),
          )
          .returning(projectTranslationRevisionColumns);
        await recordProjectTranslationRevisions(tx, {
          before,
          saved,
          actor: { actorKind: "system", actorUserId: null },
        });
      },
    );
  }
}

/**
 * Which source text an import leaves on an existing key. The last imported text is the common
 * ancestor; with none recorded the platform's text stands in, so the import takes the file's
 * text. Texts that differ only in their line break style count as equal.
 */
export function decideImportedSourceText(input: {
  fileText: string;
  platformText: string;
  lastImportedText: string | null;
  sourceTextEditable: boolean;
}): { text: string; clash: boolean } {
  if (!input.sourceTextEditable) {
    return { text: input.fileText, clash: false };
  }
  const file = withLfLineBreaks(input.fileText);
  const platform = withLfLineBreaks(input.platformText);
  const base = withLfLineBreaks(input.lastImportedText ?? input.platformText);
  if (platform === base) {
    return { text: input.fileText, clash: false };
  }
  if (file === base || file === platform) {
    return { text: input.platformText, clash: false };
  }
  return { text: input.platformText, clash: true };
}

function translationTextKey(row: { translationKeyId: string; targetLocale: string; text: string }) {
  return JSON.stringify([row.translationKeyId, row.targetLocale, row.text]);
}

/**
 * The text with every line break as LF, to compare texts whatever tool saved them. Bilingual file
 * readers return LF too.
 */
function withLfLineBreaks(text: string) {
  return text.replace(/\r\n?/g, "\n");
}

type UpsertedKeys = {
  imported: number;
  updated: number;
  /** New keys that the file itself has, so without the plural forms only target languages use. */
  added: number;
  /** Such keys whose source text changed. */
  changedKeyIds: string[];
  clashes: SourceFileSyncClash[];
};

export class ProjectTranslationService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "projects.translations");
  }

  async getRepositorySourceFileByPath(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    branchName?: string | null;
  }) {
    const [row] = await this.database
      .select({
        id: schema.repositorySourceFiles.id,
        sourcePath: schema.repositorySourceFiles.sourcePath,
        importSettings: schema.repositorySourceFiles.importSettings,
        createdAt: schema.repositorySourceFiles.createdAt,
        updatedAt: schema.repositorySourceFiles.updatedAt,
      })
      .from(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.organizationId, input.organizationId),
          eq(schema.repositorySourceFiles.projectId, input.projectId),
          eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
          eq(schema.repositorySourceFiles.branchName, input.branchName?.trim() || "main"),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  /**
   * Writes a file's keys. With `sourceTextEditable` off the file's text replaces the platform's,
   * as every upload does. On, each existing key follows a three-way rule between the file's text,
   * the platform's and the text last imported (`decideImportedSourceText`): a change on one side
   * only wins, and a change on both sides is a clash that keeps the platform's text. Every import
   * records the file's text as the last imported text, except on a clash. Returns the clashes.
   */
  async upsertKeysFromEntries(
    input: {
      organizationId: string;
      projectId: string;
      repositorySourceFileId: string;
      sourceFileVersionId?: string | null;
      entries: ProjectSourceStringEntry[];
      preserveEmptySourceText?: boolean;
      /** Move approved translations of keys whose source text changed back to `needs_review`. */
      sendApprovedToReviewOnSourceChange?: boolean;
      /**
       * The uploader said this source change keeps translations valid (a small fix), so they
       * are not flagged outdated.
       */
      keepTranslationsCurrentOnSourceChange?: boolean;
      /** Keep source text edited in the platform, by the three-way rule. */
      sourceTextEditable?: boolean;
      /**
       * Whitespace inside the text is layout (native HTML), so a change to it alone is not a
       * source change: approved translations stay approved and the key keeps its changed version.
       */
      sourceWhitespaceInsignificant?: boolean;
      /**
       * Leading and trailing whitespace is part of the string (.strings, PO, .properties), so a
       * change to it alone is a source change.
       */
      sourceEdgeWhitespaceSignificant?: boolean;
      /**
       * The markup behind each key's inline-tag placeholders. When given, it replaces every
       * written key's tags (a key missing from it has none); when omitted, keys keep theirs.
       */
      inlineTagsByKey?: ReadonlyMap<string, Record<string, string>>;
      /**
       * Who brought the file in; stored on the `sync_changes` rows the write logs. Imports are
       * system writes, so the system when left out.
       */
      syncActor?: SyncChangeActor;
    },
    database: DatabaseClient = this.database,
  ): Promise<UpsertedKeys> {
    // A savepoint when `database` is already the ingest's transaction.
    return database.transaction(async (tx) => {
      const syncActor = input.syncActor ?? { actorKind: "system" };
      await tagSyncChanges(tx, { actor: syncActor });
      return this.upsertKeyBatchesFromEntries({ ...input, syncActor }, tx);
    });
  }

  private async upsertKeyBatchesFromEntries(
    input: Parameters<ProjectTranslationService["upsertKeysFromEntries"]>[0] & {
      syncActor: SyncChangeActor;
    },
    database: DatabaseTransaction,
  ): Promise<UpsertedKeys> {
    if (input.entries.length > PROJECT_TRANSLATION_WRITE_BATCH_SIZE) {
      let imported = 0;
      let updated = 0;
      let added = 0;
      const changedKeyIds: string[] = [];
      const clashes: SourceFileSyncClash[] = [];
      for (const entries of chunkItems(input.entries, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
        const result = await this.upsertKeyBatchesFromEntries(
          {
            ...input,
            entries,
          },
          database,
        );
        imported += result.imported;
        updated += result.updated;
        added += result.added;
        changedKeyIds.push(...result.changedKeyIds);
        clashes.push(...result.clashes);
      }
      return { imported, updated, added, changedKeyIds, clashes };
    }
    const entries = input.entries
      .map((entry) => ({
        key: entry.key.trim(),
        sourceText: entry.text,
        context: entry.context?.trim() || null,
        type: entry.type?.trim() || null,
        pluralCategory: entry.plural?.category ?? null,
        pluralTargetOnly: entry.plural?.targetOnly === true,
        maxLength:
          entry.maxLength != null && entry.maxLength > 0 ? Math.trunc(entry.maxLength) : null,
        position: entry.position != null && entry.position > 0 ? Math.trunc(entry.position) : null,
        normalizedSourceText: foldTranslationSourceText(entry.text),
      }))
      .filter(
        (entry) =>
          entry.key.length > 0 &&
          (input.preserveEmptySourceText || entry.sourceText.trim().length > 0),
      );

    if (entries.length === 0) {
      return { imported: 0, updated: 0, added: 0, changedKeyIds: [], clashes: [] };
    }

    const [sourceFile] = await database
      .select({ branchName: schema.repositorySourceFiles.branchName })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.id, input.repositorySourceFileId))
      .limit(1);
    const branchName = sourceFile?.branchName ?? "main";

    const existingQuery = database
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        sourceText: schema.projectTranslationKeys.sourceText,
        importedSourceText: schema.projectTranslationKeys.importedSourceText,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
          inArray(
            schema.projectTranslationKeys.key,
            entries.map((entry) => entry.key),
          ),
        ),
      );
    // Locked before comparing, so a string edit cannot change the source text between this
    // comparison and the upsert; id order within each batch, as translation writers lock keys.
    const existing =
      input.sendApprovedToReviewOnSourceChange || input.sourceTextEditable
        ? await existingQuery.orderBy(schema.projectTranslationKeys.id).for("no key update")
        : await existingQuery;

    const existingByKey = new Map(existing.map((row) => [row.key, row]));
    const sameSource = (before: string, after: string) =>
      input.sourceWhitespaceInsignificant
        ? before.replace(/\s+/g, " ").trim() === after.replace(/\s+/g, " ").trim()
        : input.sourceEdgeWhitespaceSignificant
          ? withLfLineBreaks(before) === withLfLineBreaks(after)
          : withLfLineBreaks(before).trim() === withLfLineBreaks(after).trim();
    let updated = 0;
    let added = 0;
    const changedKeyIds: string[] = [];
    const sourceChangedKeyIds: string[] = [];
    const clashes: SourceFileSyncClash[] = [];
    const rows = entries.map((entry) => {
      const row = existingByKey.get(entry.key);
      if (!row) {
        if (!entry.pluralTargetOnly) added += 1;
        return { ...entry, importedSourceText: entry.sourceText, keepsChangedVersion: false };
      }
      updated += 1;
      const decision = decideImportedSourceText({
        fileText: entry.sourceText,
        platformText: row.sourceText,
        lastImportedText: row.importedSourceText,
        sourceTextEditable: input.sourceTextEditable ?? false,
      });
      if (decision.clash) {
        clashes.push({ key: entry.key, fileText: entry.sourceText });
      }
      // Only text this import writes counts as a source change; a kept edit leaves translations.
      const sourceUnchanged = sameSource(row.sourceText, decision.text);
      if (!sourceUnchanged) {
        sourceChangedKeyIds.push(row.id);
        if (!entry.pluralTargetOnly) changedKeyIds.push(row.id);
      }
      return {
        ...entry,
        keepsChangedVersion:
          sourceUnchanged &&
          (input.sourceWhitespaceInsignificant === true ||
            withLfLineBreaks(row.sourceText) === withLfLineBreaks(decision.text)),
        // A clash keeps its base, so it is reported on every import until one side gives way.
        importedSourceText: decision.clash ? row.importedSourceText : entry.sourceText,
        sourceText: decision.text,
        normalizedSourceText:
          decision.text === entry.sourceText
            ? entry.normalizedSourceText
            : foldTranslationSourceText(decision.text),
      };
    });
    const imported = entries.length - updated;
    // A file whose format reports an order writes every key's place; one that reports none
    // leaves the places alone, so writing a subset of keys does not clear them.
    const writesPositions = input.entries.some((entry) => entry.position != null);
    // A note that a person wrote or removed in the editor outlives the file's own.
    const importedContext = sql`case when ${schema.projectTranslationKeys.contextEditedAt} is null then excluded.context else ${schema.projectTranslationKeys.context} end`;

    await database
      .insert(schema.projectTranslationKeys)
      .values(
        rows.map((entry) => ({
          organizationId: input.organizationId,
          projectId: input.projectId,
          repositorySourceFileId: input.repositorySourceFileId,
          key: entry.key,
          branchName,
          sourceText: entry.sourceText,
          normalizedSourceText: entry.normalizedSourceText,
          importedSourceText: entry.importedSourceText,
          context: entry.context,
          type: entry.type,
          pluralCategory: entry.pluralCategory,
          pluralTargetOnly: entry.pluralTargetOnly,
          maxLength: entry.maxLength,
          position: entry.position,
          sourceFileVersionId: input.sourceFileVersionId ?? null,
          // A new string is changed by the version that adds it. Null keeps the key's version
          // (the update below coalesces), for a change to layout whitespace or line break style
          // alone.
          sourceChangedVersionId: entry.keepsChangedVersion
            ? null
            : (input.sourceFileVersionId ?? null),
          inlineTags: input.inlineTagsByKey?.get(entry.key) ?? null,
        })),
      )
      .onConflictDoUpdate({
        target: [
          schema.projectTranslationKeys.projectId,
          schema.projectTranslationKeys.repositorySourceFileId,
          schema.projectTranslationKeys.key,
        ],
        set: {
          sourceText: sql`excluded.source_text`,
          normalizedSourceText: sql`excluded.normalized_source_text`,
          importedSourceText: sql`excluded.imported_source_text`,
          context: importedContext,
          type: sql`excluded.type`,
          pluralCategory: sql`excluded.plural_category`,
          pluralTargetOnly: sql`excluded.plural_target_only`,
          maxLength: sql`coalesce(excluded.max_length, ${schema.projectTranslationKeys.maxLength})`,
          ...(input.inlineTagsByKey ? { inlineTags: sql`excluded.inline_tags` } : {}),
          ...(writesPositions ? { position: sql`excluded.position` } : {}),
          sourceFileVersionId: sql`excluded.source_file_version_id`,
          // Moves only when this import changes the source text; an unchanged string keeps the
          // version that last changed it, and so does an import that names no version.
          sourceChangedVersionId: sql`case when ${schema.projectTranslationKeys.sourceText} is distinct from excluded.source_text then coalesce(excluded.source_changed_version_id, ${schema.projectTranslationKeys.sourceChangedVersionId}) else ${schema.projectTranslationKeys.sourceChangedVersionId} end`,
          // Settling an unchanged file revisits keys without changing them; those keep their time.
          updatedAt: sql`case when ${schema.projectTranslationKeys.sourceText} is distinct from excluded.source_text or ${schema.projectTranslationKeys.importedSourceText} is distinct from excluded.imported_source_text or ${schema.projectTranslationKeys.context} is distinct from ${importedContext} or ${schema.projectTranslationKeys.type} is distinct from excluded.type or ${schema.projectTranslationKeys.maxLength} is distinct from coalesce(excluded.max_length, ${schema.projectTranslationKeys.maxLength}) or ${schema.projectTranslationKeys.sourceFileVersionId} is distinct from excluded.source_file_version_id then now() else ${schema.projectTranslationKeys.updatedAt} end`,
        },
      });
    if (input.sendApprovedToReviewOnSourceChange) {
      await sendApprovedTranslationsToReview(database, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyIds: sourceChangedKeyIds,
        actor: input.syncActor,
      });
    }
    if (!input.keepTranslationsCurrentOnSourceChange) {
      await markTranslationsSourceOutdated(database, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyIds: sourceChangedKeyIds,
      });
    }

    this.log.info(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: input.repositorySourceFileId,
        imported,
        updated,
        clashes: clashes.length,
        total: entries.length,
      },
      "upserted project translation keys",
    );

    return { imported, updated, added, changedKeyIds, clashes };
  }

  async setKeyMaxLength(input: {
    organizationId: string;
    projectId: string;
    translationKeyId: string;
    maxLength: number | null;
    repositorySourceFileId?: string;
    /** Who changes the key; stored on its `sync_changes` row. */
    actor: SyncChangeActor;
  }): Promise<{ updated: boolean; maxLength: number | null }> {
    const normalizedMaxLength =
      input.maxLength != null && input.maxLength > 0 ? Math.trunc(input.maxLength) : null;

    const updated = await this.database.transaction(async (tx) => {
      await tagSyncChanges(tx, { actor: input.actor });
      return tx
        .update(schema.projectTranslationKeys)
        .set({
          maxLength: normalizedMaxLength,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.projectTranslationKeys.organizationId, input.organizationId),
            eq(schema.projectTranslationKeys.projectId, input.projectId),
            eq(schema.projectTranslationKeys.id, input.translationKeyId),
            input.repositorySourceFileId
              ? eq(
                  schema.projectTranslationKeys.repositorySourceFileId,
                  input.repositorySourceFileId,
                )
              : undefined,
          ),
        )
        .returning({ maxLength: schema.projectTranslationKeys.maxLength });
    });

    return {
      updated: updated.length > 0,
      maxLength: updated[0]?.maxLength ?? null,
    };
  }

  async setKeysHidden(input: {
    organizationId: string;
    projectId: string;
    translationKeyIds: string[];
    isHidden: boolean;
    repositorySourceFileId?: string;
    /** Who changes the keys; stored on their `sync_changes` rows. */
    actor: SyncChangeActor;
  }): Promise<{ updatedCount: number }> {
    const translationKeyIds = [...new Set(input.translationKeyIds)];
    if (translationKeyIds.length === 0) {
      return { updatedCount: 0 };
    }

    const updated = await this.database.transaction(async (tx) => {
      await tagSyncChanges(tx, { actor: input.actor });
      return tx
        .update(schema.projectTranslationKeys)
        .set({
          isHidden: input.isHidden,
          // A person's choice, so a sync no longer owns the hidden state.
          hiddenBySyncAt: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.projectTranslationKeys.organizationId, input.organizationId),
            eq(schema.projectTranslationKeys.projectId, input.projectId),
            inArray(schema.projectTranslationKeys.id, translationKeyIds),
            input.repositorySourceFileId
              ? eq(
                  schema.projectTranslationKeys.repositorySourceFileId,
                  input.repositorySourceFileId,
                )
              : undefined,
          ),
        )
        .returning({ id: schema.projectTranslationKeys.id });
    });

    this.log.info(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        requestedCount: translationKeyIds.length,
        updatedCount: updated.length,
        isHidden: input.isHidden,
      },
      "updated native translation key hidden state",
    );

    return { updatedCount: updated.length };
  }

  async isKeyHidden(input: { projectId: string; translationKeyId: string }): Promise<boolean> {
    const [key] = await this.database
      .select({ isHidden: schema.projectTranslationKeys.isHidden })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.id, input.translationKeyId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
        ),
      )
      .limit(1);

    return Boolean(key?.isHidden);
  }

  /**
   * The keys among `keys` hidden in a file: the file bound on `jobId` (the version branch the job
   * translates) when it has one in this project, else the file at `sourcePath` on `main`.
   */
  async listHiddenKeysForSourcePath(input: {
    projectId: string;
    sourcePath: string;
    jobId?: string;
    keys: string[];
  }): Promise<string[]> {
    const keys = [...new Set(input.keys.filter((key) => key.trim().length > 0))];
    if (keys.length === 0) {
      return [];
    }

    const [jobFile] = input.jobId
      ? await this.database
          .select({ id: schema.repositorySourceFileVersions.repositorySourceFileId })
          .from(schema.translationJobDetails)
          .innerJoin(
            schema.repositorySourceFileVersions,
            eq(
              schema.repositorySourceFileVersions.id,
              schema.translationJobDetails.sourceFileVersionId,
            ),
          )
          .where(
            and(
              eq(schema.translationJobDetails.jobId, input.jobId),
              eq(schema.repositorySourceFileVersions.projectId, input.projectId),
            ),
          )
          .limit(1)
      : [];
    const [sourceFile] = jobFile
      ? [jobFile]
      : await this.database
          .select({ id: schema.repositorySourceFiles.id })
          .from(schema.repositorySourceFiles)
          .where(
            and(
              eq(schema.repositorySourceFiles.projectId, input.projectId),
              eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
              eq(schema.repositorySourceFiles.branchName, "main"),
            ),
          )
          .limit(1);

    if (!sourceFile) {
      return [];
    }

    const hiddenKeys = await this.database
      .select({ key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
          eq(schema.projectTranslationKeys.isHidden, true),
          inArray(schema.projectTranslationKeys.key, keys),
        ),
      );

    return hiddenKeys.map((row) => row.key);
  }

  async countKeysForFile(input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
    targetLocale?: string;
    search?: string;
    queueFilter?: ProjectFileContentEditorQueueFilter;
    queueFilterQualifier?: string;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
  }) {
    const [row] = await this.database
      .select({ total: count() })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          translationKeysFileConditions(input),
          translationKeysSearchCondition(input),
          translationKeysQueueFilterCondition({
            organizationId: input.organizationId,
            projectId: input.projectId,
            targetLocale: input.targetLocale,
            queueFilter: input.queueFilter,
            queueFilterQualifier: input.queueFilterQualifier,
            advancedFilter: input.advancedFilter,
            repositorySourceFileId: input.repositorySourceFileId,
          }),
        ),
      );

    return Number(row?.total ?? 0);
  }

  /** The collation of the language a queue is sorted by, or null when it is not sorted by a text. */
  private async queueTextCollation(input: {
    projectId: string;
    targetLocale?: string;
    queueSort?: ProjectFileContentEditorQueueSort;
  }) {
    const alphabet = queueSortAlphabet(input.queueSort);
    if (!alphabet) return null;

    let locale = input.targetLocale;
    if (alphabet === "source") {
      const [project] = await this.database
        .select({ sourceLocale: schema.projects.sourceLocale })
        .from(schema.projects)
        .where(eq(schema.projects.id, input.projectId))
        .limit(1);
      locale = project?.sourceLocale ?? undefined;
    }

    const names = queueCollationNames(locale ?? "");
    const result = await this.database.execute<{ name: string }>(sql`
      select collname::text as name
      from pg_collation
      where collprovider = 'i' and collnamespace = 'pg_catalog'::regnamespace
        and collname::text in (${sql.join(
          names.map((name) => sql`${name}`),
          sql`, `,
        )})
    `);
    const available = new Set(result.rows.map((row) => row.name));
    return names.find((name) => available.has(name)) ?? null;
  }

  async listKeysForFile(input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
    targetLocale?: string;
    limit?: number;
    offset?: number;
    search?: string;
    queueFilter?: ProjectFileContentEditorQueueFilter;
    queueFilterQualifier?: string;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
    queueSort?: ProjectFileContentEditorQueueSort;
    includeSyncHidden?: boolean;
  }) {
    const limit = input.limit ?? 2_000;
    const offset = input.offset ?? 0;
    const textCollation = await this.queueTextCollation(input);

    return this.database
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        importedSourceText: schema.projectTranslationKeys.importedSourceText,
        sourceText: schema.projectTranslationKeys.sourceText,
        context: schema.projectTranslationKeys.context,
        type: schema.projectTranslationKeys.type,
        maxLength: schema.projectTranslationKeys.maxLength,
        metadata: schema.projectTranslationKeys.metadata,
        isHidden: schema.projectTranslationKeys.isHidden,
        hiddenBySyncAt: schema.projectTranslationKeys.hiddenBySyncAt,
        awaitsSourceReview: awaitsSourceReviewSql(),
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          translationKeysFileConditions(input),
          translationKeysSearchCondition(input),
          translationKeysQueueFilterCondition({
            organizationId: input.organizationId,
            projectId: input.projectId,
            targetLocale: input.targetLocale,
            queueFilter: input.queueFilter,
            queueFilterQualifier: input.queueFilterQualifier,
            advancedFilter: input.advancedFilter,
            repositorySourceFileId: input.repositorySourceFileId,
          }),
        ),
      )
      .orderBy(
        ...translationKeysQueueOrderBy({
          organizationId: input.organizationId,
          projectId: input.projectId,
          targetLocale: input.targetLocale,
          queueSort: input.queueSort,
          textCollation,
        }),
      )
      .limit(limit)
      .offset(offset);
  }

  async countKeysForProject(input: {
    organizationId: string;
    projectId: string;
    targetLocale?: string;
    search?: string;
    queueFilter?: ProjectFileContentEditorQueueFilter;
    queueFilterQualifier?: string;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
    sourcePaths?: readonly string[] | null;
    branchName?: string | null;
  }) {
    const [row] = await this.database
      .select({ total: count() })
      .from(schema.projectTranslationKeys)
      .innerJoin(
        schema.repositorySourceFiles,
        eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
      )
      .where(
        and(
          translationKeysProjectConditions(input),
          translationKeysSourcePathFilter(input.sourcePaths),
          translationKeysSearchCondition(input),
          translationKeysQueueFilterCondition({
            organizationId: input.organizationId,
            projectId: input.projectId,
            targetLocale: input.targetLocale,
            queueFilter: input.queueFilter,
            queueFilterQualifier: input.queueFilterQualifier,
            advancedFilter: input.advancedFilter,
            branchName: input.branchName,
          }),
        ),
      );

    return Number(row?.total ?? 0);
  }

  /**
   * Counts every language's strings by state in two queries, whatever the number of languages. The
   * counts are those of `countKeysForProject` with the queue filter of the same name.
   */
  async countKeyStatesByLocale(input: {
    organizationId: string;
    projectId: string;
    targetLocales: readonly string[];
    sourcePaths?: readonly string[] | null;
  }): Promise<ProjectKeyStateCounts[]> {
    const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
    const inFile = sql`${keys.hiddenBySyncAt} is null`;
    const hasText = sql`trim(${translations.text}) != ''`;
    const countWhere = (condition: SQL) =>
      sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
    const conditions = and(
      // The `hidden` filter is the one that also reads strings a sync dropped from their file.
      translationKeysProjectConditions({ ...input, queueFilter: "hidden" }),
      translationKeysSourcePathFilter(input.sourcePaths),
    );

    const [keyRow] = await this.database
      .select({
        total: countWhere(inFile),
        visible: countWhere(sql`${inFile} and not ${keys.isHidden}`),
        hidden: countWhere(sql`${keys.isHidden}`),
        removed: countWhere(sql`not (${inFile})`),
      })
      .from(keys)
      .innerJoin(
        schema.repositorySourceFiles,
        eq(keys.repositorySourceFileId, schema.repositorySourceFiles.id),
      )
      .where(conditions);

    const localeRows =
      input.targetLocales.length === 0
        ? []
        : await this.database
            .select({
              locale: translations.targetLocale,
              translatedVisible: countWhere(
                sql`not ${keys.isHidden} and ${hasText} and ${translations.status} != 'rejected'`,
              ),
              needsReview: countWhere(sql`${hasText} and ${translations.status} != 'approved'`),
              approved: countWhere(sql`${translations.status} = 'approved'`),
            })
            .from(translations)
            .innerJoin(keys, eq(translations.translationKeyId, keys.id))
            .innerJoin(
              schema.repositorySourceFiles,
              eq(keys.repositorySourceFileId, schema.repositorySourceFiles.id),
            )
            .where(
              and(
                conditions,
                inFile,
                eq(translations.organizationId, input.organizationId),
                eq(translations.projectId, input.projectId),
                inArray(translations.targetLocale, [...input.targetLocales]),
              ),
            )
            .groupBy(translations.targetLocale);
    const byLocale = new Map(localeRows.map((row) => [row.locale, row]));

    const { total, visible, hidden, removed } = keyRow!;
    return input.targetLocales.map((locale) => {
      const row = byLocale.get(locale);
      return {
        locale,
        total,
        untranslated: visible - (row?.translatedVisible ?? 0),
        needsReview: row?.needsReview ?? 0,
        approved: row?.approved ?? 0,
        hidden,
        removed,
      };
    });
  }

  async listKeysForProject(input: {
    organizationId: string;
    projectId: string;
    targetLocale?: string;
    limit?: number;
    offset?: number;
    search?: string;
    queueFilter?: ProjectFileContentEditorQueueFilter;
    queueFilterQualifier?: string;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
    queueSort?: ProjectFileContentEditorQueueSort;
    sourcePaths?: readonly string[] | null;
    branchName?: string | null;
  }) {
    const limit = input.limit ?? 2_000;
    const offset = input.offset ?? 0;
    const textCollation = await this.queueTextCollation(input);
    const conditions = and(
      translationKeysProjectConditions(input),
      translationKeysSourcePathFilter(input.sourcePaths),
      translationKeysSearchCondition(input),
      translationKeysQueueFilterCondition({
        organizationId: input.organizationId,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        queueFilter: input.queueFilter,
        queueFilterQualifier: input.queueFilterQualifier,
        advancedFilter: input.advancedFilter,
        branchName: input.branchName,
      }),
    );
    const orderBy = translationKeysQueueOrderBy({
      organizationId: input.organizationId,
      projectId: input.projectId,
      targetLocale: input.targetLocale,
      queueSort: input.queueSort,
      includeSourcePath: true,
    });

    if (!input.queueSort || input.queueSort === "file_order") {
      // Files come first in path order (the offset 0 keeps that subquery apart) and each file's keys
      // are read in key order through its index, so a page stops once it has its rows instead of
      // sorting every key on the branch. The subqueries take the tables' names, so the shared
      // conditions and order, which name those tables, apply unchanged.
      const result = await this.database.execute<{
        id: string;
        key: string;
        sourceText: string;
        context: string | null;
        type: string | null;
        maxLength: number | null;
        metadata: (typeof schema.projectTranslationKeys.$inferSelect)["metadata"];
        isHidden: boolean;
        sourcePath: string;
      }>(sql`
        select ${schema.projectTranslationKeys}.id, ${schema.projectTranslationKeys}.key,
          ${schema.projectTranslationKeys}.source_text as "sourceText",
          ${schema.projectTranslationKeys}.context, ${schema.projectTranslationKeys}.type,
          ${schema.projectTranslationKeys}.max_length as "maxLength",
          ${schema.projectTranslationKeys}.metadata,
          ${schema.projectTranslationKeys}.is_hidden as "isHidden",
          ${schema.repositorySourceFiles}.source_path as "sourcePath"
        from (
          select f.id, f.source_path
          from ${schema.repositorySourceFiles} f
          where f.organization_id = ${input.organizationId} and f.project_id = ${input.projectId}
          order by f.source_path
          offset 0
        ) as ${schema.repositorySourceFiles}
        cross join lateral (
          select *
          from ${schema.projectTranslationKeys}
          where ${schema.projectTranslationKeys.repositorySourceFileId} = ${schema.repositorySourceFiles}.id
            and ${conditions}
          order by ${schema.projectTranslationKeys.key}, ${schema.projectTranslationKeys.id}
        ) as ${schema.projectTranslationKeys}
        order by ${sql.join(orderBy, sql`, `)}
        limit ${limit}
        offset ${offset}
      `);
      return result.rows;
    }

    return this.database
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        sourceText: schema.projectTranslationKeys.sourceText,
        context: schema.projectTranslationKeys.context,
        type: schema.projectTranslationKeys.type,
        maxLength: schema.projectTranslationKeys.maxLength,
        metadata: schema.projectTranslationKeys.metadata,
        isHidden: schema.projectTranslationKeys.isHidden,
        sourcePath: schema.repositorySourceFiles.sourcePath,
      })
      .from(schema.projectTranslationKeys)
      .innerJoin(
        schema.repositorySourceFiles,
        eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
      )
      .where(
        and(
          translationKeysProjectConditions(input),
          translationKeysSourcePathFilter(input.sourcePaths),
          translationKeysSearchCondition(input),
          translationKeysQueueFilterCondition({
            organizationId: input.organizationId,
            projectId: input.projectId,
            targetLocale: input.targetLocale,
            queueFilter: input.queueFilter,
            queueFilterQualifier: input.queueFilterQualifier,
            advancedFilter: input.advancedFilter,
            branchName: input.branchName,
          }),
        ),
      )
      .orderBy(
        ...translationKeysQueueOrderBy({
          organizationId: input.organizationId,
          projectId: input.projectId,
          targetLocale: input.targetLocale,
          queueSort: input.queueSort,
          includeSourcePath: true,
          textCollation,
        }),
      )
      .limit(limit)
      .offset(offset);
  }

  async getVisibleKeyById(input: {
    organizationId: string;
    projectId: string;
    translationKeyId: string;
  }) {
    const [key] = await this.database
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        sourceText: schema.projectTranslationKeys.sourceText,
        context: schema.projectTranslationKeys.context,
        type: schema.projectTranslationKeys.type,
        maxLength: schema.projectTranslationKeys.maxLength,
        metadata: schema.projectTranslationKeys.metadata,
        isHidden: schema.projectTranslationKeys.isHidden,
        sourcePath: schema.repositorySourceFiles.sourcePath,
      })
      .from(schema.projectTranslationKeys)
      .innerJoin(
        schema.repositorySourceFiles,
        eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
      )
      .where(
        and(
          eq(schema.projectTranslationKeys.organizationId, input.organizationId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.id, input.translationKeyId),
          eq(schema.projectTranslationKeys.isHidden, false),
        ),
      )
      .limit(1);

    return key ?? null;
  }

  async getTranslationsByKeyIds(input: {
    organizationId: string;
    projectId: string;
    translationKeyIds: string[];
    targetLocale: string;
  }) {
    if (input.translationKeyIds.length === 0) {
      return [];
    }

    const batches = [];
    for (const translationKeyIds of chunkItems(
      input.translationKeyIds,
      PROJECT_TRANSLATION_WRITE_BATCH_SIZE,
    )) {
      batches.push(
        await this.database
          .select({
            id: schema.projectTranslations.id,
            translationKeyId: schema.projectTranslations.translationKeyId,
            text: schema.projectTranslations.text,
            status: schema.projectTranslations.status,
            provenance: schema.projectTranslations.provenance,
            sourceOutdated: schema.projectTranslations.sourceOutdated,
            updatedAt: schema.projectTranslations.updatedAt,
          })
          .from(schema.projectTranslations)
          .where(
            and(
              eq(schema.projectTranslations.organizationId, input.organizationId),
              eq(schema.projectTranslations.projectId, input.projectId),
              eq(schema.projectTranslations.targetLocale, input.targetLocale),
              inArray(schema.projectTranslations.translationKeyId, translationKeyIds),
            ),
          ),
      );
    }
    return batches.flat();
  }

  async loadAsPrefilledEntries(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    /** When true, export every source key (translation text or source fallback). Used by sync pull. */
    includeAllSourceKeys?: boolean;
    /** When true, omit source-text fallbacks and keep only ready translations. */
    readyTranslationsOnly?: boolean;
    /**
     * When true, keep only the translations the project delivers: approved ones, with the
     * finished reviews its `deliveryRequirement` asks for.
     */
    approvedTranslationsOnly?: boolean;
    /**
     * When true, keep a translation in review that is a copy of its source. Jobs leave these out
     * to translate them again; a download writes what is saved.
     */
    keepSameAsSource?: boolean;
    /** The file's branch; the default branch when left out. */
    branchName?: string | null;
    /**
     * File jobs prefill from the repository file bound on the job (the version
     * branch the user translated), not always `main`.
     */
    jobId?: string | null;
    /**
     * Fill every string with a pseudo-translation of its source text. Saved translations, and
     * the options that choose among them, do not matter then. Hidden strings keep their source.
     * `targetLocale` is a pseudo-locale.
     */
    pseudo?: boolean;
  }): Promise<{
    prefilled: Record<string, string>;
    retryKeys: string[];
    /** Keys prefilled with an approved translation, which jobs keep as they are. */
    approvedKeys: string[];
    /** Keys with no translation whose source text waits for review, which jobs leave alone. */
    waitingKeys: string[];
    truncated: boolean;
    loadedKeyCount: number;
    maxKeyCount: number;
    translatedKeyCount: number;
    /** Visible strings that have no translation of the wanted kind yet. */
    openKeyCount: number;
    /** Source text of each split or joined segment the file has now, for `foldEditedSegments`. */
    editedSegmentSources: Record<string, string>;
  }> {
    const emptyPrefill = {
      prefilled: {},
      editedSegmentSources: {},
      retryKeys: [],
      approvedKeys: [],
      waitingKeys: [],
      truncated: false,
      loadedKeyCount: 0,
      maxKeyCount: maxKeysPerImport,
      translatedKeyCount: 0,
      openKeyCount: 0,
    };
    let sourceFileId: string | null;
    if (input.jobId?.trim()) {
      sourceFileId = await this.resolveFileJobSourceFileId({
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.jobId.trim(),
        sourcePath: input.sourcePath,
      });
    } else {
      sourceFileId =
        (
          await this.getRepositorySourceFileByPath({
            organizationId: input.organizationId,
            projectId: input.projectId,
            sourcePath: input.sourcePath,
            branchName: input.branchName,
          })
        )?.id ?? null;
    }

    if (!sourceFileId) {
      return emptyPrefill;
    }

    if (input.pseudo) {
      const pseudo = await this.loadPseudoTranslations({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: sourceFileId,
        sourcePath: input.sourcePath,
        locale: input.targetLocale,
      });
      return { ...emptyPrefill, ...pseudo };
    }

    const requirement = input.approvedTranslationsOnly
      ? await loadProjectDeliveryRequirement(input, this.database)
      : "any";

    const prefilled: Record<string, string> = {};
    const retryKeys: string[] = [];
    const approvedKeys: string[] = [];
    const waitingKeys: string[] = [];
    const editedSegmentSources: Record<string, string> = {};
    const retranslatesOutdated =
      Boolean(input.jobId?.trim()) && isPluginDocumentSourcePath(input.sourcePath);
    let loadedKeyCount = 0;
    let translatedKeyCount = 0;
    let openKeyCount = 0;
    let offset = 0;

    while (true) {
      const keys = await this.listKeysForFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: sourceFileId,
        limit: prefillKeysPageSize,
        offset,
        // Entries are matched by key, so a string an upload dropped is harmless here.
        includeSyncHidden: true,
      });

      if (keys.length === 0) {
        break;
      }

      const translations = await this.getTranslationsByKeyIds({
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyIds: keys.map((key) => key.id),
        targetLocale: input.targetLocale,
      });
      const translationByKeyId = new Map(
        translations.map((translation) => [translation.translationKeyId, translation]),
      );
      const deliverableIds = input.approvedTranslationsOnly
        ? await findDeliverableTranslationIds(
            {
              organizationId: input.organizationId,
              projectId: input.projectId,
              requirement: requirement === "any" ? "approved" : requirement,
              translations,
            },
            this.database,
          )
        : null;

      for (const key of keys) {
        if (key.hiddenBySyncAt === null && isEditedSegmentKey(key.key)) {
          editedSegmentSources[key.key] = key.sourceText;
        }
        const translation = translationByKeyId.get(key.id);
        const canPrefill =
          shouldPrefillTranslation({
            targetText: translation?.text,
            status: translation?.status,
          }) &&
          (!deliverableIds || (translation !== undefined && deliverableIds.has(translation.id)));

        if (key.isHidden) {
          if (canPrefill) {
            prefilled[key.key] = translation!.text;
            translatedKeyCount += 1;
            if (translation!.status === "approved") approvedKeys.push(key.key);
          } else if (!input.readyTranslationsOnly) {
            prefilled[key.key] = key.sourceText;
          }
          continue;
        }
        if (!canPrefill && key.hiddenBySyncAt === null) {
          openKeyCount += 1;
        }

        // A job may not translate it again before its source text is approved.
        const waiting = Boolean(input.jobId?.trim()) && key.awaitsSourceReview;
        if (waiting && !canPrefill) {
          waitingKeys.push(key.key);
        }

        const retrySameAsSource =
          !waiting &&
          !input.keepSameAsSource &&
          canPrefill &&
          shouldRetrySameAsSourcePrefill({
            sourceText: key.sourceText,
            targetText: translation!.text,
            status: translation!.status,
          });

        const retryOutdated =
          !waiting &&
          retranslatesOutdated &&
          canPrefill &&
          translation!.sourceOutdated &&
          translation!.status !== "approved";
        const retry = retrySameAsSource || retryOutdated;

        if (retry) {
          retryKeys.push(key.key);
        }

        if (canPrefill && !retry) {
          prefilled[key.key] = translation!.text;
          translatedKeyCount += 1;
          if (translation!.status === "approved") approvedKeys.push(key.key);
          continue;
        }

        if (input.includeAllSourceKeys && !input.readyTranslationsOnly) {
          prefilled[key.key] = key.sourceText;
        }
      }

      loadedKeyCount += keys.length;
      offset += keys.length;

      if (keys.length < prefillKeysPageSize) {
        break;
      }
    }

    return {
      prefilled,
      retryKeys,
      approvedKeys,
      waitingKeys,
      truncated: false,
      loadedKeyCount,
      maxKeyCount: maxKeysPerImport,
      translatedKeyCount,
      openKeyCount,
      editedSegmentSources,
    };
  }

  /** Every string of a file with its pseudo-translation, made by go-svc and not saved. */
  private async loadPseudoTranslations(input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
    sourcePath: string;
    locale: string;
  }) {
    const [file] = await this.database
      .select({
        placeholderPatterns: effectivePlaceholderPatternsSql(
          schema.repositorySourceFiles.placeholderPatterns,
          schema.repositorySourceFiles.projectId,
        ),
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.id, input.repositorySourceFileId))
      .limit(1);

    const prefilled: Record<string, string> = {};
    const editedSegmentSources: Record<string, string> = {};
    let loadedKeyCount = 0;
    let translatedKeyCount = 0;

    while (true) {
      const keys = await this.listKeysForFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: input.repositorySourceFileId,
        limit: prefillKeysPageSize,
        offset: loadedKeyCount,
        includeSyncHidden: true,
      });
      const visible = keys.filter((key) => !key.isHidden);
      if (visible.length > 0) {
        const { texts } = await createGoSvcServerClient().pseudo.translate(
          {
            locale: input.locale,
            sourcePath: input.sourcePath,
            placeholderPatterns: file?.placeholderPatterns ?? [],
            texts: visible.map((key) => key.sourceText),
          },
          { signal: AbortSignal.timeout(PSEUDO_TRANSLATE_TIMEOUT_MS) },
        );
        visible.forEach((key, index) => {
          prefilled[key.key] = texts[index]!;
        });
        translatedKeyCount += visible.length;
      }
      for (const key of keys) {
        if (key.isHidden) {
          prefilled[key.key] = key.sourceText;
        }
        if (key.hiddenBySyncAt === null && isEditedSegmentKey(key.key)) {
          editedSegmentSources[key.key] = key.sourceText;
        }
      }
      loadedKeyCount += keys.length;
      if (keys.length < prefillKeysPageSize) {
        return { prefilled, editedSegmentSources, loadedKeyCount, translatedKeyCount };
      }
    }
  }

  async persistStringJobTranslations(input: {
    organizationId: string;
    projectId: string;
    jobId: string;
    sourceLocale: string;
    translations: Array<{ locale: string; text: string }>;
    translationKeyId?: string;
  }) {
    if (!input.translationKeyId) {
      return;
    }

    const [key] = await this.database
      .select({
        id: schema.projectTranslationKeys.id,
        isHidden: schema.projectTranslationKeys.isHidden,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.id, input.translationKeyId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        ),
      )
      .limit(1);

    if (!key || key.isHidden) {
      return;
    }

    const translationValues = input.translations.map((translation) => ({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyId: key.id,
      targetLocale: translation.locale,
      text: translation.text,
      status: "needs_review" as const,
      provenance: "translation_job" as const,
      origin: "machine" as const,
      sourceJobId: input.jobId,
    }));

    if (translationValues.length === 0) {
      return;
    }

    await writeProjectTranslations(
      this.database,
      {
        organizationId: input.organizationId,
        translationKeyIds: [key.id],
        targetLocales: translationValues.map((translation) => translation.targetLocale),
        actor: { actorKind: "agent" },
        operationId: `job:${input.jobId}`,
      },
      async (tx, before) => {
        // A segment someone locked in the content editor keeps its text, as key jobs leave it.
        const locked = await listLockedSegments(tx, {
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyIds: [key.id],
          targetLocales: translationValues.map((translation) => translation.targetLocale),
        });
        // Nor does a translation someone changed after the job started.
        const startedAt = await loadJobStartedAt(tx, input);
        const dated = await dateUndoneTranslations(tx, { jobId: input.jobId, startedAt, before });
        const writable = translationValues.filter(
          (translation) =>
            !locked.has(lockedSegmentId(key.id, translation.targetLocale)) &&
            !changedSinceJobStarted(
              findTranslationSnapshot(dated, key.id, translation.targetLocale),
              { jobId: input.jobId, startedAt },
            ),
        );
        if (writable.length === 0) {
          return;
        }
        const saved = await tx
          .insert(schema.projectTranslations)
          .values(writable)
          .onConflictDoUpdate({
            target: [
              schema.projectTranslations.translationKeyId,
              schema.projectTranslations.targetLocale,
            ],
            set: {
              text: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.text ELSE excluded.text END`,
              status: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.status ELSE excluded.status END`,
              provenance: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.provenance ELSE excluded.provenance END`,
              origin: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.origin ELSE excluded.origin END`,
              sourceJobId: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.source_job_id ELSE excluded.source_job_id END`,
              reviewedAt: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.reviewed_at ELSE NULL END`,
              reviewedByUserId: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.reviewed_by_user_id ELSE NULL END`,
              updatedAt: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.updated_at ELSE now() END`,
            },
          })
          .returning(projectTranslationRevisionColumns);
        await recordProjectTranslationRevisions(tx, { before, saved });
      },
    );
  }

  /**
   * File jobs write to the repository file bound on the job (the version branch
   * the user translated), not always `main`. Jobs created before branches, or
   * without a source version, still fall back to the main file at `sourcePath`.
   */
  private async resolveFileJobSourceFileId(input: {
    organizationId: string;
    projectId: string;
    jobId: string;
    sourcePath: string;
  }): Promise<string | null> {
    const [details] = await this.database
      .select({ sourceFileVersionId: schema.translationJobDetails.sourceFileVersionId })
      .from(schema.translationJobDetails)
      .where(eq(schema.translationJobDetails.jobId, input.jobId))
      .limit(1);

    if (details?.sourceFileVersionId) {
      const [version] = await this.database
        .select({
          repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
          organizationId: schema.repositorySourceFileVersions.organizationId,
          projectId: schema.repositorySourceFileVersions.projectId,
        })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.id, details.sourceFileVersionId))
        .limit(1);
      if (
        version?.repositorySourceFileId &&
        version.organizationId === input.organizationId &&
        version.projectId === input.projectId
      ) {
        return version.repositorySourceFileId;
      }
    }

    const [sourceFile] = await this.database
      .select({ id: schema.repositorySourceFiles.id })
      .from(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.organizationId, input.organizationId),
          eq(schema.repositorySourceFiles.projectId, input.projectId),
          eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
          eq(schema.repositorySourceFiles.branchName, DEFAULT_PROJECT_BRANCH_NAME),
        ),
      )
      .limit(1);

    return sourceFile?.id ?? null;
  }

  /**
   * The machine translation engine a file job ran a language on, for the strings' activity, or null
   * when it ran on an LLM.
   */
  private async loadFileJobEngineModelId(input: {
    organizationId: string;
    jobId: string;
    targetLocale: string;
  }) {
    const [job] = await this.database
      .select({ provenance: schema.jobs.generationProvenance })
      .from(schema.jobs)
      .where(
        and(eq(schema.jobs.id, input.jobId), eq(schema.jobs.organizationId, input.organizationId)),
      )
      .limit(1);
    const model = generationModelForLocale(
      parseGenerationProvenance(job?.provenance),
      input.targetLocale,
    );
    return model && isMachineTranslationProvider(model.provider)
      ? `${model.provider}/${model.model}`
      : null;
  }

  async persistFileJobTranslations(input: {
    organizationId: string;
    projectId: string;
    jobId: string;
    sourcePath: string;
    sourceLocale: string;
    targetLocale: string;
    sourceEntries: Record<string, string>;
    targetEntries: Record<string, string>;
    /** Keys saved as approved: exact or in-context memory matches the project confirms. */
    approvedKeys?: readonly string[];
    /** Approved keys also locked, so they skip post-editing. */
    lockKeys?: readonly string[];
    /** Keys holding the translation memory's text, saved with the `memory` origin. */
    memoryKeys?: readonly string[];
    /** The job's key for each stored key spelled otherwise in the file (`fileKeysByStoredKey`). */
    fileKeyByStoredKey?: Readonly<Record<string, string>>;
  }): Promise<{
    matchedKeyCount: number;
    /**
     * Keys whose text the project did not take from the job: missing or hidden, or the project
     * keeps someone else's text. A string an earlier attempt of the job saved is not one of them,
     * nor is one that already held the job's answer.
     */
    unsavedKeys: string[];
  } | null> {
    const sourceFileId = await this.resolveFileJobSourceFileId(input);
    if (!sourceFileId) {
      return null;
    }

    const targetKeys = Object.keys(input.targetEntries);
    if (targetKeys.length === 0) {
      return { matchedKeyCount: 0, unsavedKeys: [] };
    }

    const keys: Array<{
      id: string;
      /** As the job names it, which may have edge spaces the stored key lacks. */
      key: string;
      isHidden: boolean | null;
    }> = [];
    const fileKeyByStoredKey = new Map(Object.entries(input.fileKeyByStoredKey ?? {}));
    const storedKeyByFileKey = new Map(
      [...fileKeyByStoredKey].map(([storedKey, fileKey]) => [fileKey, storedKey]),
    );
    const storedKeys = targetKeys.map((key) => storedKeyByFileKey.get(key) ?? key);
    for (const keyBatch of chunkItems(storedKeys, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
      const rows = await this.database
        .select({
          id: schema.projectTranslationKeys.id,
          key: schema.projectTranslationKeys.key,
          isHidden: schema.projectTranslationKeys.isHidden,
        })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, input.projectId),
            eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFileId),
            inArray(schema.projectTranslationKeys.key, keyBatch),
          ),
        );
      keys.push(
        ...rows.map((row) => ({ ...row, key: fileKeyByStoredKey.get(row.key) ?? row.key })),
      );
    }

    // A segment someone locked in the content editor keeps its text, as key jobs leave it. Each
    // batch reads the locks inside its transaction, after locking its keys.
    const lockedKeyIds = new Set<string>();
    const savedKeyIds = new Set<string>();
    const result = () => {
      const savedKeys = new Set(
        keys.filter((key) => savedKeyIds.has(key.id)).map((key) => key.key),
      );
      return {
        matchedKeyCount: keys.length,
        unsavedKeys: targetKeys.filter((key) => !savedKeys.has(key)),
      };
    };
    const approvedKeys = new Set(input.approvedKeys ?? []);
    const memoryKeys = new Set(input.memoryKeys ?? []);
    const reviewedAt = new Date();
    const translationValues = keys.flatMap((key) => {
      if (key.isHidden) {
        return [];
      }

      const targetText = input.targetEntries[key.key];
      if (!targetText?.trim()) {
        return [];
      }

      const approved = approvedKeys.has(key.key);
      return [
        {
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyId: key.id,
          targetLocale: input.targetLocale,
          text: targetText,
          status: approved ? ("approved" as const) : ("needs_review" as const),
          provenance: "translation_job" as const,
          origin: memoryKeys.has(key.key) ? ("memory" as const) : ("machine" as const),
          sourceJobId: input.jobId,
          reviewedAt: approved ? reviewedAt : null,
        },
      ];
    });

    if (translationValues.length === 0) {
      return result();
    }

    const engineModelId = await this.loadFileJobEngineModelId(input);
    const memoryKeyIds = new Set(
      translationValues.flatMap((translation) =>
        translation.origin === "memory" ? [translation.translationKeyId] : [],
      ),
    );

    for (const translationBatch of chunkItems(
      translationValues,
      PROJECT_TRANSLATION_WRITE_BATCH_SIZE,
    )) {
      const { changes, written } = await writeProjectTranslations(
        this.database,
        {
          organizationId: input.organizationId,
          translationKeyIds: translationBatch.map((translation) => translation.translationKeyId),
          targetLocales: [input.targetLocale],
          actor: { actorKind: "agent" },
          operationId: `job:${input.jobId}`,
        },
        async (tx, before) => {
          const locked = await listLockedSegments(tx, {
            organizationId: input.organizationId,
            projectId: input.projectId,
            translationKeyIds: translationBatch.map((translation) => translation.translationKeyId),
            targetLocales: [input.targetLocale],
          });
          const waiting = await listKeysAwaitingSourceReview(
            {
              projectId: input.projectId,
              translationKeyIds: translationBatch.map(
                (translation) => translation.translationKeyId,
              ),
            },
            tx,
          );
          const startedAt = await loadJobStartedAt(tx, input);
          const dated = await dateUndoneTranslations(tx, { jobId: input.jobId, startedAt, before });
          const written = translationBatch.filter((translation) => {
            const existing = findTranslationSnapshot(
              dated,
              translation.translationKeyId,
              input.targetLocale,
            );
            // Saved by an earlier attempt, and perhaps locked or reviewed since.
            if (holdsJobText(existing, { jobId: input.jobId, text: translation.text })) {
              savedKeyIds.add(translation.translationKeyId);
            }
            if (locked.has(lockedSegmentId(translation.translationKeyId, input.targetLocale))) {
              lockedKeyIds.add(translation.translationKeyId);
              return false;
            }
            // Its source text went back to review while the job ran.
            if (waiting.has(translation.translationKeyId)) return false;
            // A translation someone changed after the job started keeps their text.
            if (changedSinceJobStarted(existing, { jobId: input.jobId, startedAt })) return false;
            // It keeps its own text and job, and writing it would still log a change.
            if (existing?.status === "approved") return false;
            if (alreadySaved(existing, translation)) {
              savedKeyIds.add(translation.translationKeyId);
              return false;
            }
            return true;
          });
          if (written.length === 0) {
            return { changes: [], written };
          }
          const saved = await tx
            .insert(schema.projectTranslations)
            .values(written)
            .onConflictDoUpdate({
              target: [
                schema.projectTranslations.translationKeyId,
                schema.projectTranslations.targetLocale,
              ],
              set: {
                text: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.text ELSE excluded.text END`,
                status: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.status ELSE excluded.status END`,
                provenance: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.provenance ELSE excluded.provenance END`,
                origin: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.origin ELSE excluded.origin END`,
                sourceJobId: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.source_job_id ELSE excluded.source_job_id END`,
                reviewedAt: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.reviewed_at ELSE excluded.reviewed_at END`,
                reviewedByUserId: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.reviewed_by_user_id ELSE NULL END`,
                updatedAt: sql`CASE WHEN project_translations.status = 'approved' THEN project_translations.updated_at ELSE now() END`,
              },
            })
            .returning(projectTranslationRevisionColumns);
          await recordProjectTranslationRevisions(tx, { before, saved });
          const texts = new Map(
            written.map(({ translationKeyId, text }) => [translationKeyId, text]),
          );
          for (const row of saved) {
            const text = texts.get(row.translationKeyId);
            if (text !== undefined && holdsJobText(row, { jobId: input.jobId, text })) {
              savedKeyIds.add(row.translationKeyId);
            }
          }
          return { changes: agentTranslationChanges(before, saved), written };
        },
      );
      const approvedKeyIds = new Set(
        written.flatMap((translation) =>
          translation.status === "approved" ? [translation.translationKeyId] : [],
        ),
      );
      for (const nextStatus of ["needs_review", "approved"] as const) {
        const segments = changes.filter(
          (change) => approvedKeyIds.has(change.segmentId) === (nextStatus === "approved"),
        );
        if (segments.length > 0) {
          // Text from the translation memory was not generated, so no engine is named for it.
          for (const [modelId, fromMemory] of [
            [engineModelId, false],
            [null, true],
          ] as const) {
            const ofSource = segments.filter(
              (segment) => memoryKeyIds.has(segment.segmentId) === fromMemory,
            );
            if (ofSource.length === 0) continue;
            await enqueueFileJobAgentTranslationActivities({
              jobId: input.jobId,
              modelId,
              nextStatus,
              organizationId: input.organizationId,
              projectId: input.projectId,
              sourcePath: input.sourcePath,
              targetLocale: input.targetLocale,
              segments: ofSource,
            });
          }
        }
      }
    }

    const lockKeys = new Set((input.lockKeys ?? []).filter((key) => approvedKeys.has(key)));
    const lockKeyIds = keys
      .filter((key) => lockKeys.has(key.key) && !key.isHidden && !lockedKeyIds.has(key.id))
      .map((key) => key.id);
    await this.lockApprovedTranslations({
      organizationId: input.organizationId,
      projectId: input.projectId,
      jobId: input.jobId,
      targetLocale: input.targetLocale,
      translationKeyIds: lockKeyIds,
    });
    return result();
  }

  /**
   * Locks the translations a job confirmed from an exact memory match, so they skip post-editing.
   * Only translations this job approved are locked: one a person approved before stays theirs to
   * lock.
   */
  private async lockApprovedTranslations(input: {
    organizationId: string;
    projectId: string;
    jobId: string;
    targetLocale: string;
    translationKeyIds: string[];
  }) {
    for (const batch of chunkItems(input.translationKeyIds, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
      const approved = await this.database
        .select({ translationKeyId: schema.projectTranslations.translationKeyId })
        .from(schema.projectTranslations)
        .where(
          and(
            eq(schema.projectTranslations.organizationId, input.organizationId),
            eq(schema.projectTranslations.projectId, input.projectId),
            eq(schema.projectTranslations.targetLocale, input.targetLocale),
            eq(schema.projectTranslations.status, "approved"),
            eq(schema.projectTranslations.sourceJobId, input.jobId),
            inArray(schema.projectTranslations.translationKeyId, batch),
          ),
        );
      if (approved.length === 0) continue;
      await this.database.transaction(async (tx) => {
        // A job's automatic lock: no person chose it.
        await tagSyncChanges(tx, {
          actor: { actorKind: "system" },
          operationId: `job:${input.jobId}`,
        });
        await tx
          .insert(schema.projectContentEditorSegmentLocks)
          .values(
            approved.map((row) => ({
              organizationId: input.organizationId,
              projectId: input.projectId,
              targetLocale: input.targetLocale,
              externalStringId: row.translationKeyId,
              lockedByUserId: null,
            })),
          )
          .onConflictDoNothing();
      });
    }
  }

  /** The keys locked in one language, by lowercase id (the editor's lock id for a key). */
  async lockedTranslationKeyIds(input: {
    organizationId: string;
    projectId: string;
    targetLocale: string;
    keyIds: string[];
  }): Promise<Set<string>> {
    const locked = new Set<string>();
    for (const keyBatch of chunkItems(input.keyIds, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
      const rows = await this.database
        .select({ id: schema.projectContentEditorSegmentLocks.externalStringId })
        .from(schema.projectContentEditorSegmentLocks)
        .where(
          and(
            eq(schema.projectContentEditorSegmentLocks.organizationId, input.organizationId),
            eq(schema.projectContentEditorSegmentLocks.projectId, input.projectId),
            eq(schema.projectContentEditorSegmentLocks.targetLocale, input.targetLocale),
            inArray(
              schema.projectContentEditorSegmentLocks.externalStringId,
              keyBatch.flatMap((id) => [id, id.toLowerCase()]),
            ),
          ),
        );
      for (const row of rows) locked.add(row.id.toLowerCase());
    }
    return locked;
  }

  /**
   * Indexes of the import rows that fail a QA check the project makes must fix. A row whose
   * text equals the current translation changes nothing, so it is not checked, as in the
   * public API's bilingual import. Nothing is checked when the policy has no must-fix check.
   */
  private async mustFixImportFailures(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    sourceFileId: string;
    keys: ReadonlyArray<{ id: string; sourceText: string; maxLength: number | null }>;
    values: ReadonlyArray<{ translationKeyId: string; text: string }>;
    comparable: (text: string) => string;
  }): Promise<Set<number>> {
    if (input.values.length === 0) return new Set();
    const [project] = await this.database
      .select({ qaCheckPolicy: schema.projects.qaCheckPolicy })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.id, input.projectId),
          eq(schema.projects.organizationId, input.organizationId),
        ),
      )
      .limit(1);
    const mustFixTypes = serverMustFixCheckTypes(project?.qaCheckPolicy, input.targetLocale);
    if (mustFixTypes.size === 0) return new Set();
    if (
      onlyCharacterLimit(mustFixTypes) &&
      !input.keys.some((key) => key.maxLength !== null && key.maxLength > 0)
    ) {
      return new Set();
    }

    const [fileSettings] = await this.database
      .select({
        messageFormat: schema.repositorySourceFiles.messageFormat,
        placeholderPatterns: effectivePlaceholderPatternsSql(
          schema.repositorySourceFiles.placeholderPatterns,
          schema.repositorySourceFiles.projectId,
        ),
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.id, input.sourceFileId))
      .limit(1);

    const currentText = new Map<string, string>();
    for (const keyBatch of chunkItems(
      input.values.map((value) => value.translationKeyId),
      PROJECT_TRANSLATION_WRITE_BATCH_SIZE,
    )) {
      const rows = await this.database
        .select({
          translationKeyId: schema.projectTranslations.translationKeyId,
          text: schema.projectTranslations.text,
        })
        .from(schema.projectTranslations)
        .where(
          and(
            eq(schema.projectTranslations.organizationId, input.organizationId),
            eq(schema.projectTranslations.targetLocale, input.targetLocale),
            inArray(schema.projectTranslations.translationKeyId, keyBatch),
          ),
        );
      for (const row of rows) currentText.set(row.translationKeyId, row.text);
    }

    const keyById = new Map(input.keys.map((key) => [key.id, key]));
    const checked = input.values.flatMap((value, index) => {
      const key = keyById.get(value.translationKeyId);
      if (!key) return [];
      const current = currentText.get(value.translationKeyId);
      if (current !== undefined && input.comparable(current) === input.comparable(value.text)) {
        return [];
      }
      return [{ index, key, text: value.text }];
    });
    const violations = await findMustFixViolations({
      mustFixTypes,
      customChecks: project?.qaCheckPolicy?.custom_check?.rules,
      targetLocale: input.targetLocale,
      isAllowedStrayText: allowedStrayText(input),
      rows: checked.map(({ key, text }) => ({
        sourceText: key.sourceText,
        targetText: text,
        sourcePath: input.sourcePath,
        maxLength: key.maxLength,
        messageFormat: fileSettings?.messageFormat ?? null,
        placeholderPatterns: fileSettings?.placeholderPatterns ?? null,
      })),
    });
    return new Set([...violations.keys()].map((position) => checked[position]!.index));
  }

  /**
   * Migrates already-translated entries into a target locale, matching them to
   * existing source keys for the given file. Imported translations are stored with
   * provenance `import` and overwrite the existing translation for the key/locale pair.
   *
   * `status` picks what the import does:
   * - `approved` (the default, used by integrations) writes and approves every entry.
   * - `approve_changed` approves only entries whose text differs from the current
   *   translation; an unchanged one keeps its status and origin.
   * - `needs_review` writes changed entries for review; an unchanged one is kept as well.
   */
  async importApprovedTranslationsFromEntries(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    entries: Record<string, string>;
    actorUserId?: string | null;
    /** Native version branch; the default branch when omitted. */
    branchName?: string | null;
    /** What the import does with each entry. Defaults to approving every entry. */
    status?: ImportedTranslationStatus;
    /**
     * Another key to try for an entry whose own key is not a source key, such as an XLIFF
     * unit's `name` when its `id` is a translation tool's own id.
     */
    keyAliases?: Record<string, string>;
    /**
     * Skip an entry whose inline-tag placeholders differ from its key's source text: file
     * renderers would drop it for the source text. Bilingual imports set this; skipped keys are
     * listed in `tagMismatchKeys`.
     */
    requireMatchingInlineTags?: boolean;
    /**
     * Treat texts that differ only in CR LF or LF line breaks as equal, and keep the stored line
     * breaks. Bilingual imports set this: their readers return every line break as LF.
     */
    ignoreLineBreakStyle?: boolean;
    /**
     * A file a person uploads (`ImportProtections`): skips hidden and locked strings, entries
     * equal to the source and approved translations unless the options allow them. Integrations
     * that mirror a CMS leave it out.
     */
    protections?: ImportProtections;
  }): Promise<ImportedTranslationCounts> {
    const entryKeys = Object.keys(input.entries);
    if (entryKeys.length === 0) {
      return { matched: 0, imported: 0, skipped: 0, empty: 0, unmatched: 0, unchanged: 0 };
    }
    const importStatus = input.status ?? "approved";
    const rowStatus: "approved" | "needs_review" =
      importStatus === "needs_review" ? "needs_review" : "approved";
    // Only "approve every entry" rewrites a translation whose text the file did not change.
    const keepUnchanged = importStatus !== "approved";
    const comparable = input.ignoreLineBreakStyle ? withLfLineBreaks : (text: string) => text;

    const branchName = resolvedProjectBranchName(input.branchName);
    const [sourceFile] = await this.database
      .select({ id: schema.repositorySourceFiles.id })
      .from(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.organizationId, input.organizationId),
          eq(schema.repositorySourceFiles.projectId, input.projectId),
          eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
          eq(schema.repositorySourceFiles.branchName, branchName),
        ),
      )
      .limit(1);

    if (!sourceFile) {
      return {
        matched: 0,
        imported: 0,
        skipped: entryKeys.length,
        empty: 0,
        unmatched: entryKeys.length,
        unchanged: 0,
        ...(input.protections
          ? {
              skippedKeys: {
                unmatched: entryKeys.slice(0, MAX_SKIPPED_IMPORT_KEYS).map(shortSkippedImportKey),
              },
            }
          : {}),
      };
    }

    // An integration import that only brings back a translation's current text has not reviewed
    // it, so a translation in review stays there (a source change sends approved ones there with
    // their text kept). An import by a person (a bilingual or translation file) approves.
    let keepUnchangedInReview = false;
    if (!input.actorUserId) {
      const [project] = await this.database
        .select({
          approvedTranslationsOnSourceChange: schema.projects.approvedTranslationsOnSourceChange,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.id, input.projectId),
            eq(schema.projects.organizationId, input.organizationId),
          ),
        )
        .limit(1);
      keepUnchangedInReview = project?.approvedTranslationsOnSourceChange === "needs_review";
    }

    const keyAliases = input.keyAliases ?? {};
    const lookupKeys = [
      ...new Set([
        ...entryKeys,
        ...entryKeys.flatMap((key) => (Object.hasOwn(keyAliases, key) ? [keyAliases[key]!] : [])),
      ]),
    ];
    const sourceKeys: Array<{
      id: string;
      key: string;
      sourceText: string;
      isHidden: boolean;
      maxLength: number | null;
    }> = [];
    for (const keyBatch of chunkItems(lookupKeys, PROJECT_TRANSLATION_WRITE_BATCH_SIZE)) {
      const rows = await this.database
        .select({
          id: schema.projectTranslationKeys.id,
          key: schema.projectTranslationKeys.key,
          sourceText: schema.projectTranslationKeys.sourceText,
          isHidden: schema.projectTranslationKeys.isHidden,
          maxLength: schema.projectTranslationKeys.maxLength,
        })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, input.projectId),
            eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
            inArray(schema.projectTranslationKeys.key, keyBatch),
          ),
        );
      sourceKeys.push(...rows);
    }

    const { keys, entries, unmatchedKeys } = resolveImportedEntryKeys(
      input.entries,
      keyAliases,
      sourceKeys,
    );
    const protections = input.protections;
    const lockedKeyIds = protections
      ? await this.lockedTranslationKeyIds({
          organizationId: input.organizationId,
          projectId: input.projectId,
          targetLocale: input.targetLocale,
          keyIds: keys.map((key) => key.id),
        })
      : new Set<string>();

    const approved = rowStatus === "approved";
    const reviewedAt = approved ? new Date() : null;
    const reviewedByUserId = approved ? (input.actorUserId ?? null) : null;
    const actorUserId = input.actorUserId ?? null;

    const tagMismatchKeys: string[] = [];
    const skippedKeys: SkippedImportKeys = {};
    const noteSkipped = (reason: TranslationImportSkipReason, key: string) => {
      const listed = (skippedKeys[reason] ??= []);
      if (listed.length < MAX_SKIPPED_IMPORT_KEYS) listed.push(shortSkippedImportKey(key));
    };
    for (const key of unmatchedKeys) noteSkipped("unmatched", key);
    let hidden = 0;
    let locked = 0;
    let equalToSource = 0;
    let keptApproved = 0;
    const candidateValues = keys.flatMap((key) => {
      const text = entries[key.key];
      if (!text?.trim()) {
        noteSkipped("empty", key.key);
        return [];
      }
      if (protections) {
        if (key.isHidden) {
          hidden += 1;
          noteSkipped("hidden", key.key);
          return [];
        }
        if (lockedKeyIds.has(key.id.toLowerCase())) {
          locked += 1;
          noteSkipped("locked", key.key);
          return [];
        }
        if (
          !protections.allowEqualToSource &&
          comparable(text.trim()) === comparable(key.sourceText.trim())
        ) {
          equalToSource += 1;
          noteSkipped("equalToSource", key.key);
          return [];
        }
      }
      if (input.requireMatchingInlineTags && !inlineTagsMatch(key.sourceText, text)) {
        tagMismatchKeys.push(key.key);
        return [];
      }

      return [
        {
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyId: key.id,
          targetLocale: input.targetLocale,
          text,
          status: rowStatus,
          provenance: "import" as const,
          // An import does not say who wrote the text.
          origin: "unknown" as const,
          reviewedAt,
          reviewedByUserId,
        },
      ];
    });

    // A file a person uploads is held to the project's must-fix QA checks, as editor saves and
    // the public API's bilingual import are (`internal/i18n/qaenforce`).
    const mustFixIndexes = protections
      ? await this.mustFixImportFailures({
          organizationId: input.organizationId,
          projectId: input.projectId,
          sourcePath: input.sourcePath,
          targetLocale: input.targetLocale,
          sourceFileId: sourceFile.id,
          keys,
          values: candidateValues,
          comparable,
        })
      : new Set<number>();
    const qaMustFix = mustFixIndexes.size;
    const keyNames = new Map(keys.map((key) => [key.id, key.key]));
    const qaMustFixKeys = candidateValues.flatMap((value, index) =>
      mustFixIndexes.has(index) ? [keyNames.get(value.translationKeyId)!] : [],
    );
    for (const key of qaMustFixKeys) noteSkipped("qaMustFix", key);
    const translationValues =
      qaMustFix > 0
        ? candidateValues.filter((_, index) => !mustFixIndexes.has(index))
        : candidateValues;

    const matched = keys.length;
    const written = translationValues.length;
    const tagMismatch = tagMismatchKeys.length;
    const protectedSkips = hidden + locked + equalToSource + qaMustFix;
    const empty = matched - written - tagMismatch - protectedSkips;
    const unmatched = entryKeys.length - matched;
    let unchanged = 0;
    const countsWith = (unchangedCount: number): ImportedTranslationCounts => ({
      matched,
      imported: written - unchangedCount - keptApproved,
      skipped: empty + unmatched + tagMismatch + protectedSkips + keptApproved,
      empty,
      unmatched,
      unchanged: unchangedCount,
      ...(input.requireMatchingInlineTags ? { tagMismatchKeys } : {}),
      ...(protections
        ? { hidden, locked, equalToSource, keptApproved, qaMustFix, qaMustFixKeys, skippedKeys }
        : {}),
    });

    if (translationValues.length === 0) {
      return countsWith(0);
    }

    const operationId = `import:${randomUUID()}`;
    // An import split over several transactions is one bulk write for the sync change log.
    const bulk = translationValues.length > SYNC_CHANGES_RESET_THRESHOLD;
    const actor: TranslationRevisionActor = {
      actorKind: actorUserId ? "user" : "system",
      actorUserId,
    };
    for (const translationBatch of chunkItems(
      translationValues,
      PROJECT_TRANSLATION_WRITE_BATCH_SIZE,
    )) {
      await writeProjectTranslations(
        this.database,
        {
          organizationId: input.organizationId,
          translationKeyIds: translationBatch.map((translation) => translation.translationKeyId),
          targetLocales: [input.targetLocale],
          actor: userOrSystemSyncActor(actorUserId),
          operationId,
          bulk,
        },
        async (tx, before) => {
          const unchangedInReview = new Set(
            [...before.values()]
              .filter((row) => keepUnchangedInReview && row.status === "needs_review")
              .map((row) => translationTextKey(row)),
          );
          // A translation whose line breaks the file format rewrote keeps its stored text.
          const storedTexts = new Map(
            input.ignoreLineBreakStyle
              ? [...before.values()].map((row) => [row.translationKeyId, row.text] as const)
              : [],
          );
          const batch = translationBatch.map((row) => {
            const stored = storedTexts.get(row.translationKeyId);
            return stored !== undefined && comparable(stored) === comparable(row.text)
              ? { ...row, text: stored }
              : row;
          });
          // A person's import leaves a translation the file did not change as it was.
          const unchangedText = new Set(
            keepUnchanged ? [...before.values()].map((row) => translationTextKey(row)) : [],
          );
          // An approved translation stays unless the person chose to overwrite approved ones.
          const approvedKeyIds = new Set(
            protections && !protections.overwriteApproved
              ? [...before.values()]
                  .filter((row) => row.status === "approved")
                  .map((row) => row.translationKeyId)
              : [],
          );
          const values = batch.filter((row) => {
            const textKey = translationTextKey(row);
            if (unchangedText.has(textKey)) {
              unchanged += 1;
              return false;
            }
            if (approvedKeyIds.has(row.translationKeyId)) {
              keptApproved += 1;
              noteSkipped("keptApproved", keyNames.get(row.translationKeyId)!);
              return false;
            }
            return !unchangedInReview.has(textKey);
          });
          // Rows an integration keeps in review still count as imported: the platform holds
          // the remote text, and integrations read a shortfall as a language left to translate.
          if (values.length === 0) return;
          const saved = await tx
            .insert(schema.projectTranslations)
            .values(values)
            .onConflictDoUpdate({
              target: [
                schema.projectTranslations.translationKeyId,
                schema.projectTranslations.targetLocale,
              ],
              set: {
                text: sql`excluded.text`,
                status: sql`excluded.status`,
                provenance: sql`excluded.provenance`,
                origin: translationOriginOnConflict("import"),
                sourceJobId: sql`NULL`,
                reviewedAt: sql`excluded.reviewed_at`,
                reviewedByUserId: sql`excluded.reviewed_by_user_id`,
                updatedAt: sql`now()`,
              },
            })
            .returning(projectTranslationRevisionColumns);
          await recordProjectTranslationRevisions(tx, { before, saved, actor, operationId });
          // Approved imports go into the project's writable memories, never failing the import.
          await writeApprovedTranslationsToProjectMemoriesSafely(tx, {
            organizationId: input.organizationId,
            projectId: input.projectId,
            translationIds: saved.filter((row) => row.status === "approved").map((row) => row.id),
          });
        },
      );
    }

    const counts = countsWith(unchanged);
    const { skippedKeys: _keys, ...logged } = counts;
    this.log.info(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        status: importStatus,
        ...logged,
      },
      "imported project translations",
    );

    return counts;
  }
}

export const projectTranslationService = new ProjectTranslationService();

/** One language's strings by state. */
export type ProjectKeyStateCounts = {
  locale: string;
  /** Strings the source files hold now, hidden ones included. */
  total: number;
  untranslated: number;
  needsReview: number;
  approved: number;
  /** Hidden strings, including `removed` ones that are hidden. */
  hidden: number;
  /** Strings that are no longer in their source file. Not in `total`. */
  removed: number;
};

/** What a file a person uploads may change. Both are off unless the person turns them on. */
export type ImportProtections = {
  /** Import entries whose text equals the source text. */
  allowEqualToSource?: boolean;
  /** Replace translations that are already approved. */
  overwriteApproved?: boolean;
};

/**
 * What an import does: approve every entry, approve only changed entries, or put changed
 * entries in review.
 */
export type ImportedTranslationStatus = TranslationImportStatus;

export type ImportedTranslationCounts = {
  /** Entries whose key is in the source file. */
  matched: number;
  /** Translations written. */
  imported: number;
  /** Matched entries whose text equals the current translation, left as they were. */
  unchanged: number;
  /** Entries not written: `empty` plus `unmatched`. */
  skipped: number;
  /** Matched entries with no target text. */
  empty: number;
  /** Entries whose key is not in the source file. */
  unmatched: number;
  /**
   * With `requireMatchingInlineTags`: matched entries skipped because their inline tags differ
   * from the source text's. Counted in `skipped`.
   */
  tagMismatchKeys?: string[];
  /** With `protections`: entries skipped because their string is hidden. Counted in `skipped`. */
  hidden?: number;
  /** With `protections`: entries skipped because their string is locked in this language. */
  locked?: number;
  /** With `protections`: entries skipped because their text equals the source text. */
  equalToSource?: number;
  /** With `protections`: entries that would have replaced an approved translation. */
  keptApproved?: number;
  /**
   * With `protections`: entries that would change a translation to text failing a QA check
   * the project makes must fix. Counted in `skipped`.
   */
  qaMustFix?: number;
  /** With `protections`: the keys of the entries counted in `qaMustFix`. */
  qaMustFixKeys?: string[];
  /** With `protections`: the first keys that were skipped for each reason. */
  skippedKeys?: SkippedImportKeys;
};

export const getRepositorySourceFileByPath = (
  input: Parameters<ProjectTranslationService["getRepositorySourceFileByPath"]>[0],
) => projectTranslationService.getRepositorySourceFileByPath(input);

export const upsertProjectTranslationKeysFromEntries = (
  input: Parameters<ProjectTranslationService["upsertKeysFromEntries"]>[0],
) => projectTranslationService.upsertKeysFromEntries(input);

export const setProjectTranslationKeysHidden = (
  input: Parameters<ProjectTranslationService["setKeysHidden"]>[0],
) => projectTranslationService.setKeysHidden(input);

export const setProjectTranslationKeyMaxLength = (
  input: Parameters<ProjectTranslationService["setKeyMaxLength"]>[0],
) => projectTranslationService.setKeyMaxLength(input);

export const isProjectTranslationKeyHidden = (
  input: Parameters<ProjectTranslationService["isKeyHidden"]>[0],
) => projectTranslationService.isKeyHidden(input);

export const listHiddenProjectTranslationKeysForSourcePath = (
  input: Parameters<ProjectTranslationService["listHiddenKeysForSourcePath"]>[0],
) => projectTranslationService.listHiddenKeysForSourcePath(input);

export const countProjectTranslationKeysForFile = (
  input: Parameters<ProjectTranslationService["countKeysForFile"]>[0],
) => projectTranslationService.countKeysForFile(input);

export const listProjectTranslationKeysForFile = (
  input: Parameters<ProjectTranslationService["listKeysForFile"]>[0],
) => projectTranslationService.listKeysForFile(input);

export const countProjectTranslationKeysForProject = (
  input: Parameters<ProjectTranslationService["countKeysForProject"]>[0],
) => projectTranslationService.countKeysForProject(input);

export const countProjectKeyStatesByLocale = (
  input: Parameters<ProjectTranslationService["countKeyStatesByLocale"]>[0],
) => projectTranslationService.countKeyStatesByLocale(input);

export const listProjectTranslationKeysForProject = (
  input: Parameters<ProjectTranslationService["listKeysForProject"]>[0],
) => projectTranslationService.listKeysForProject(input);

export const getProjectTranslationsByKeyIds = (
  input: Parameters<ProjectTranslationService["getTranslationsByKeyIds"]>[0],
) => projectTranslationService.getTranslationsByKeyIds(input);

export const loadProjectTranslationsAsPrefilledEntries = (
  input: Parameters<ProjectTranslationService["loadAsPrefilledEntries"]>[0],
) => projectTranslationService.loadAsPrefilledEntries(input);

export const persistStringJobTranslations = (
  input: Parameters<ProjectTranslationService["persistStringJobTranslations"]>[0],
) => projectTranslationService.persistStringJobTranslations(input);

export const persistFileJobTranslations = (
  input: Parameters<ProjectTranslationService["persistFileJobTranslations"]>[0],
) => projectTranslationService.persistFileJobTranslations(input);

/**
 * Matches each imported entry to a source key: its own key first, then its alias. A source key
 * takes the first entry that names it, so an alias never overwrites an entry matched by key.
 */
export function resolveImportedEntryKeys<SourceKey extends { id: string; key: string }>(
  importedEntries: Record<string, string>,
  keyAliases: Record<string, string>,
  sourceKeys: ReadonlyArray<SourceKey>,
) {
  const sourceKeyByKey = new Map(sourceKeys.map((sourceKey) => [sourceKey.key, sourceKey]));
  const entries: Record<string, string> = {};
  const keys: SourceKey[] = [];
  const claim = (key: string, text: string) => {
    const sourceKey = sourceKeyByKey.get(key);
    if (!sourceKey || Object.hasOwn(entries, key)) return false;
    entries[key] = text;
    keys.push(sourceKey);
    return true;
  };
  const aliased: Array<{ key: string; alias: string; text: string }> = [];
  const unmatchedKeys: string[] = [];
  for (const [key, text] of Object.entries(importedEntries)) {
    if (claim(key, text)) continue;
    const alias = Object.hasOwn(keyAliases, key) ? keyAliases[key] : undefined;
    if (alias === undefined) unmatchedKeys.push(key);
    else aliased.push({ key, alias, text });
  }
  for (const { key, alias, text } of aliased) {
    if (!claim(alias, text)) unmatchedKeys.push(key);
  }
  return { keys, entries, unmatchedKeys };
}

export const importApprovedProjectTranslationsFromEntries = (
  input: Parameters<ProjectTranslationService["importApprovedTranslationsFromEntries"]>[0],
) => projectTranslationService.importApprovedTranslationsFromEntries(input);
