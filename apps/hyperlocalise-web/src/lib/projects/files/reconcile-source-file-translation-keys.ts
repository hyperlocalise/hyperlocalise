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
import { and, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";

import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import { tagSyncChanges, type SyncChangeActor } from "@/lib/sync/sync-changes";
import { sandboxCliFoldsHtmlSentences } from "@/lib/translation/sandbox-cli-version";

import {
  documentKeyLayoutForSourcePath,
  renameDocumentKeysToFollowText,
} from "./document-key-follow";
import { hideKeysMissingFromSync, unhideKeysSyncHid } from "./hide-keys-missing-from-sync";
import { pluralCategoriesUsedByLocales, withTargetPluralForms } from "./target-plural-form-entries";
import { htmlInlineTagsForTexts } from "./html-inline-tags";
import { applySegmentEdits, isSegmentJoinKey, normalizeSegmentEdits } from "./segment-edits";
import { sourceEdgeWhitespaceSignificant } from "./source-edge-whitespace";
import { isYamlFilename } from "./yaml-locale-root";
import { withYamlPluralForms } from "./yaml-plural-forms";
import {
  SYNC_REPORT_KEY_LIMIT,
  type SourceFileStringChanges,
  type SourceFileSyncReport,
} from "./source-file-sync-report";

const logger = createLogger("reconcile-source-file-translation-keys");

/**
 * Office readers name what each placeholder stands for. Repeated paragraphs group by text and
 * these tags, so a bold label and an italic one stay apart.
 */
function officeInlineTagsByKey(entries: ProjectSourceStringEntry[]): {
  inlineTagsByKey?: ReadonlyMap<string, Record<string, string>>;
} {
  if (!entries.some((entry) => entry.inlineTags)) {
    return {};
  }
  return {
    inlineTagsByKey: new Map(
      entries.flatMap((entry) =>
        entry.inlineTags ? [[entry.key.trim(), entry.inlineTags] as const] : [],
      ),
    ),
  };
}

/**
 * HTML tags are found from the page, which has no join markers; a joined segment keeps the
 * tags its entry names for them.
 */
function withJoinMarkerTags(
  tagsByKey: Map<string, Record<string, string>>,
  entries: ProjectSourceStringEntry[],
): Map<string, Record<string, string>> {
  for (const entry of entries) {
    if (entry.inlineTags && isSegmentJoinKey(entry.key)) {
      tagsByKey.set(entry.key, { ...entry.inlineTags, ...tagsByKey.get(entry.key) });
    }
  }
  return tagsByKey;
}

/**
 * The snapshot's entries with trimmed keys, one per key. A file that has a key twice (or twice
 * once trimmed, such as `"a "` and `"a"`) keeps the last, as JSON readers do, and the key is
 * reported; entries with a blank key are dropped. The rest of the file imports either way.
 */
export function uniqueSourceEntries(entries: ProjectSourceStringEntry[]): {
  entries: ProjectSourceStringEntry[];
  duplicateKeys: string[];
} {
  const byKey = new Map<string, ProjectSourceStringEntry>();
  const duplicateKeys = new Set<string>();
  for (const entry of entries) {
    const key = entry.key.trim();
    if (!key) {
      continue;
    }
    if (byKey.has(key)) {
      duplicateKeys.add(key);
      // Deleted first so the key takes the place of its last occurrence.
      byKey.delete(key);
    }
    byKey.set(key, entry.key === key ? entry : { ...entry, key });
  }
  return { entries: [...byKey.values()], duplicateKeys: [...duplicateKeys] };
}

export async function reconcileSourceFileTranslationKeys(input: {
  organizationId: string;
  projectId: string;
  repositorySourceFileId: string;
  sourceFileVersionId: string;
  workflowRunId: string;
  entries: ProjectSourceStringEntry[];
  /** Native HTML source text; set only for `.html` / `.htm` files. */
  sourceHtml?: string;
  /**
   * Repository path of the source file. Markdown, MDX, AsciiDoc, plain text and PDF keys are
   * positional, so for those the stored keys follow their text before the upsert.
   */
  sourcePath?: string;
}) {
  const { entries: readEntries, duplicateKeys } = uniqueSourceEntries(input.entries);
  if (duplicateKeys.length > 0) {
    logger.warn(
      {
        projectId: input.projectId,
        sourceFileVersionId: input.sourceFileVersionId,
        duplicateKeyCount: duplicateKeys.length,
      },
      "source snapshot has duplicate keys; the last of each was imported",
    );
  }

  return db.transaction(async (tx) => {
    // Uploads upsert this same row. The lock serializes publication with uploads
    // and other reconciliations, while parsing happens outside the transaction.
    const [file] = await tx
      .select()
      .from(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.id, input.repositorySourceFileId),
          eq(schema.repositorySourceFiles.organizationId, input.organizationId),
          eq(schema.repositorySourceFiles.projectId, input.projectId),
        ),
      )
      .for("update");
    if (!file) throw new Error("Source file not found");
    // Segments translators split or joined replace the paragraphs they cover, when those still
    // read as they did.
    const { entries: editedEntries, staleCount: staleSegmentEditCount } = applySegmentEdits(
      readEntries,
      normalizeSegmentEdits(file.segmentEdits),
    );
    if (staleSegmentEditCount > 0) {
      logger.info(
        {
          projectId: input.projectId,
          sourceFileVersionId: input.sourceFileVersionId,
          staleSegmentEditCount,
        },
        "segment edits whose paragraphs changed were not applied",
      );
    }
    const fileEntries = isYamlFilename(file.sourcePath)
      ? withYamlPluralForms(editedEntries)
      : editedEntries;
    const keys = new Set(fileEntries.map((entry) => entry.key));

    const [version] = await tx
      .select()
      .from(schema.repositorySourceFileVersions)
      .where(
        and(
          eq(schema.repositorySourceFileVersions.id, input.sourceFileVersionId),
          eq(schema.repositorySourceFileVersions.repositorySourceFileId, file.id),
          eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
          eq(schema.repositorySourceFileVersions.projectId, input.projectId),
        ),
      )
      .for("update");
    if (!version) throw new Error("Source version not found");
    if (version.ingestWorkflowRunId !== input.workflowRunId) {
      throw new Error("Source ingest is not owned by this workflow");
    }
    const [latest] = await tx
      .select({ id: schema.repositorySourceFileVersions.id })
      .from(schema.repositorySourceFileVersions)
      .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, file.id))
      .orderBy(
        desc(schema.repositorySourceFileVersions.createdAt),
        desc(schema.repositorySourceFileVersions.id),
      )
      .limit(1);
    if (latest?.id !== version.id) {
      await tx
        .update(schema.repositorySourceFileVersions)
        .set({
          ingestState: "skipped",
          ingestedAt: new Date(),
          ingestError: null,
        })
        .where(
          and(
            eq(schema.repositorySourceFileVersions.id, version.id),
            eq(schema.repositorySourceFileVersions.ingestState, "ingesting"),
          ),
        );
      return { status: "superseded" as const };
    }

    // The published version read again, for instance after its import settings changed.
    const rereadsReconciledVersion = file.reconciledSourceFileVersionId === version.id;
    if (rereadsReconciledVersion && version.ingestState !== "ingesting") {
      return { status: "ingested" as const };
    }
    if (version.ingestState === "skipped") {
      return { status: "superseded" as const };
    }
    if (version.ingestState !== "ingesting") {
      throw new Error("Source version is not ingesting");
    }
    // Ingest writes keys and translations as the system, for the person who uploaded the file.
    const syncActor: SyncChangeActor = {
      actorKind: "system",
      actorUserId: version.uploadedByUserId,
    };
    await tagSyncChanges(tx, { actor: syncActor });

    const [project] = await tx
      .select({
        approvedTranslationsOnSourceChange: schema.projects.approvedTranslationsOnSourceChange,
        sourceTextEditable: schema.projects.sourceTextEditable,
        targetLocales: schema.projects.targetLocales,
      })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.id, input.projectId),
          eq(schema.projects.organizationId, input.organizationId),
        ),
      );
    // Plural forms the target locales use and the file lacks become keys of their own, kept
    // like the file's keys by the missing-key steps below.
    const entries = withTargetPluralForms(
      fileEntries,
      fileEntries.some((entry) => entry.plural)
        ? await pluralCategoriesUsedByLocales(tx, project?.targetLocales ?? [])
        : new Set(),
    );
    for (const entry of entries) {
      keys.add(entry.key.trim());
    }
    if (input.sourceHtml) {
      // Before the upsert overwrites each row's source text with whatever now sits at its key.
      const { renameHtmlKeysToFollowSentences } = await import("./html-key-follow");
      await renameHtmlKeysToFollowSentences(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: file.id,
        entries,
        sourceHtml: input.sourceHtml,
      });
    }
    const documentKeyLayout =
      !input.sourceHtml && input.sourcePath
        ? documentKeyLayoutForSourcePath(input.sourcePath)
        : undefined;
    if (documentKeyLayout) {
      // Same as HTML: before the upsert gives each row whatever text now sits at its key.
      await renameDocumentKeysToFollowText(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: file.id,
        entries: fileEntries,
        layout: documentKeyLayout,
      });
    }
    const { added, changedKeyIds, clashes } =
      await new ProjectTranslationService().upsertKeysFromEntries(
        {
          ...input,
          entries,
          ...(input.sourceHtml
            ? {
                inlineTagsByKey: withJoinMarkerTags(
                  htmlInlineTagsForTexts(
                    input.sourceHtml,
                    new Map(entries.map((entry) => [entry.key, entry.text])),
                  ),
                  entries,
                ),
              }
            : officeInlineTagsByKey(entries)),
          preserveEmptySourceText: true,
          sendApprovedToReviewOnSourceChange:
            project?.approvedTranslationsOnSourceChange === "needs_review" &&
            !version.keepApprovedTranslations,
          keepTranslationsCurrentOnSourceChange: version.keepApprovedTranslations === true,
          sourceTextEditable: project?.sourceTextEditable ?? false,
          sourceWhitespaceInsignificant: input.sourceHtml !== undefined,
          sourceEdgeWhitespaceSignificant: sourceEdgeWhitespaceSignificant(file.sourcePath),
          syncActor,
        },
        tx,
      );
    if (input.sourceHtml) {
      const { trimHtmlTranslationLayoutSpace } = await import("./html-key-follow");
      await trimHtmlTranslationLayoutSpace(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: file.id,
        actor: syncActor,
      });
    }
    if (input.sourceHtml && sandboxCliFoldsHtmlSentences()) {
      // Before missing keys are deleted or hidden, while split-key rows can still be read.
      const { carryHtmlSplitTranslationsToSentenceKeys } =
        await import("./html-sentence-key-carry");
      await carryHtmlSplitTranslationsToSentenceKeys(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: file.id,
        sourceHtml: input.sourceHtml,
        actor: syncActor,
      });
    }
    if (rereadsReconciledVersion) {
      // Keys from the earlier read of this version still carry its id; the ones this read
      // dropped must lose it, so they are hidden like keys a new upload drops.
      await releaseKeysMissingFromReread(tx, {
        repositorySourceFileId: file.id,
        sourceFileVersionId: version.id,
        keys,
      });
    }
    let missingKeys: string[] = [];
    // Keys an upload no longer has are hidden, whatever brought the file in, so a partial file
    // or a branch that briefly drops keys loses no translations, and translation jobs skip
    // hidden keys. They come back with their translations when a later version has them again.
    // Only an uploader who asks for it deletes them, and only when the upload is first read: a
    // later read with other file settings leaves out strings the uploaded file still has. Only
    // keys hidden this way are unhidden.
    const keepsMissingKeys = rereadsReconciledVersion || !version.deleteMissingKeys;
    const shownAgain = await unhideKeysSyncHid(tx, {
      repositorySourceFileId: file.id,
      sourceFileVersionId: version.id,
    });
    const missingFromVersion = and(
      eq(schema.projectTranslationKeys.organizationId, input.organizationId),
      eq(schema.projectTranslationKeys.projectId, input.projectId),
      eq(schema.projectTranslationKeys.repositorySourceFileId, file.id),
      sql`${schema.projectTranslationKeys.sourceFileVersionId} IS DISTINCT FROM ${version.id}::uuid`,
    );
    // Before the keys are hidden or deleted. A later read of the same version only follows a
    // change of settings, so it keeps the first counts.
    const stringChanges: SourceFileStringChanges | null = rereadsReconciledVersion
      ? version.stringChanges
      : {
          ...addedAndChanged({ added, changedKeyIds, shownAgain }),
          removed: await countVisibleFileKeys(tx, missingFromVersion),
        };
    if (keepsMissingKeys) {
      missingKeys = await hideKeysMissingFromSync(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: file.id,
        keepVersionId: version.id,
      });
    } else {
      await tx.delete(schema.projectTranslationKeys).where(missingFromVersion);
    }
    // Clashes are kept whatever brought the file in, so the next sync can settle them; the
    // whole list, since settling needs each clash's file text.
    const syncReport: SourceFileSyncReport | null =
      keepsMissingKeys || clashes.length > 0 || duplicateKeys.length > 0
        ? {
            ...(clashes.length > 0 ? { clashes } : {}),
            ...(duplicateKeys.length > 0
              ? {
                  duplicateKeys: duplicateKeys.slice(0, SYNC_REPORT_KEY_LIMIT),
                  ...(duplicateKeys.length > SYNC_REPORT_KEY_LIMIT
                    ? { duplicateKeyCount: duplicateKeys.length }
                    : {}),
                }
              : {}),
            missingKeys: missingKeys.slice(0, SYNC_REPORT_KEY_LIMIT),
            ...(missingKeys.length > SYNC_REPORT_KEY_LIMIT
              ? { missingKeyCount: missingKeys.length }
              : {}),
          }
        : null;
    await tx
      .update(schema.repositorySourceFiles)
      .set({
        reconciledSourceFileVersionId: version.id,
      })
      .where(eq(schema.repositorySourceFiles.id, file.id));
    await tx
      .update(schema.repositorySourceFileVersions)
      .set({
        ingestState: "ingested",
        ingestedAt: new Date(),
        ingestError: null,
        syncReport,
        stringChanges,
      })
      .where(eq(schema.repositorySourceFileVersions.id, version.id));
    return { status: "ingested" as const, ...(syncReport ? { syncReport } : {}) };
  });
}

/** A string that an earlier version left out counts as added when it comes back, not as changed. */
function addedAndChanged(read: {
  added: number;
  changedKeyIds: string[];
  shownAgain: { id: string; pluralTargetOnly: boolean }[];
}): Pick<SourceFileStringChanges, "added" | "changed"> {
  const shownAgain = new Set(read.shownAgain.map((key) => key.id));
  return {
    added: read.added + read.shownAgain.filter((key) => !key.pluralTargetOnly).length,
    changed: read.changedKeyIds.filter((id) => !shownAgain.has(id)).length,
  };
}

async function countVisibleFileKeys(database: DatabaseClient, where: SQL | undefined) {
  const [row] = await database
    .select({ count: count() })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        where,
        eq(schema.projectTranslationKeys.isHidden, false),
        eq(schema.projectTranslationKeys.pluralTargetOnly, false),
      ),
    );
  return row?.count ?? 0;
}

const RELEASE_BATCH_SIZE = 1000;

async function releaseKeysMissingFromReread(
  database: DatabaseClient,
  input: { repositorySourceFileId: string; sourceFileVersionId: string; keys: Set<string> },
) {
  const stamped = await database
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
        eq(schema.projectTranslationKeys.sourceFileVersionId, input.sourceFileVersionId),
      ),
    );
  const staleIds = stamped.filter((row) => !input.keys.has(row.key)).map((row) => row.id);
  for (let start = 0; start < staleIds.length; start += RELEASE_BATCH_SIZE) {
    await database
      .update(schema.projectTranslationKeys)
      .set({ sourceFileVersionId: null })
      .where(
        inArray(
          schema.projectTranslationKeys.id,
          staleIds.slice(start, start + RELEASE_BATCH_SIZE),
        ),
      );
  }
}
