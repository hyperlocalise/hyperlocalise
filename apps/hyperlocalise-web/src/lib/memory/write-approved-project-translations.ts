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
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { incrementMemoryEntryVersionSql } from "@/lib/memory/memory-entry-lifecycle";
import { memoryEntryContextKey } from "@/lib/translation/memory-entry-context";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

const log = createLogger("approved-translation-memory");

/** Rows per read and per upsert, well under the Postgres bind limit. */
const APPROVED_MEMORY_WRITE_BATCH_SIZE = 500;

type WriteApprovedTranslationsInput = {
  organizationId: string;
  projectId: string;
  /** `project_translations` ids; only approved, non-empty ones are written. */
  translationIds: readonly string[];
  /**
   * Memories to write instead of the project's writable ones, such as its Master TMs on
   * promotion. The caller checks they are active native memories attached to the project.
   */
  memoryIds?: readonly string[];
};

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/**
 * The project's writable attachments to active native memories of its workspace that take
 * translations from projects by themselves.
 */
async function writableMemoryIds(
  database: DatabaseClient,
  input: { organizationId: string; projectId: string },
): Promise<string[]> {
  const rows = await database
    .select({ id: schema.memories.id })
    .from(schema.projectMemories)
    .innerJoin(
      schema.memories,
      and(
        eq(schema.memories.id, schema.projectMemories.memoryId),
        eq(schema.memories.organizationId, schema.projectMemories.organizationId),
      ),
    )
    .where(
      and(
        eq(schema.projectMemories.organizationId, input.organizationId),
        eq(schema.projectMemories.projectId, input.projectId),
        eq(schema.projectMemories.writable, true),
        eq(schema.memories.source, "native"),
        eq(schema.memories.status, "active"),
        eq(schema.memories.autoAddFromProjects, true),
      ),
    )
    .orderBy(asc(schema.projectMemories.priority), asc(schema.projectMemories.createdAt));
  return rows.map((row) => row.id);
}

/**
 * Writes approved project translations into the project's writable memories as approved units,
 * the way go-svc's `projectmemory` package does: one unit per source text and context (the
 * string key and its context note), external key `<key id>:<target locale>`. Read-only,
 * archived, draft and external memories are skipped. Returns the units written.
 */
export async function writeApprovedTranslationsToProjectMemories(
  database: DatabaseClient,
  input: WriteApprovedTranslationsInput,
): Promise<number> {
  const translationIds = [...new Set(input.translationIds)];
  if (translationIds.length === 0) return 0;

  const memoryIds = input.memoryIds
    ? [...input.memoryIds]
    : await writableMemoryIds(database, input);
  if (memoryIds.length === 0) return 0;

  const [project] = await database
    .select({ sourceLocale: schema.projects.sourceLocale })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  const sourceLocale = project?.sourceLocale?.trim().replaceAll("_", "-");
  if (!sourceLocale) return 0;

  // One unit per target locale, source and context: a statement may write each unit once.
  const unitsByKey = new Map<
    string,
    Omit<typeof schema.memoryEntries.$inferInsert, "memoryId"> & { externalKey: string }
  >();
  for (const batch of chunk(translationIds, APPROVED_MEMORY_WRITE_BATCH_SIZE)) {
    const rows = await database
      .select({
        key: schema.projectTranslationKeys.key,
        context: schema.projectTranslationKeys.context,
        sourceText: schema.projectTranslationKeys.sourceText,
        translationKeyId: schema.projectTranslationKeys.id,
        translationId: schema.projectTranslations.id,
        targetLocale: schema.projectTranslations.targetLocale,
        targetText: schema.projectTranslations.text,
        sourcePath: schema.repositorySourceFiles.sourcePath,
        reviewedByUserId: schema.projectTranslations.reviewedByUserId,
        reviewedAt: schema.projectTranslations.reviewedAt,
      })
      .from(schema.projectTranslations)
      .innerJoin(
        schema.projectTranslationKeys,
        eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
      )
      .leftJoin(
        schema.repositorySourceFiles,
        eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
      )
      .where(
        and(
          eq(schema.projectTranslations.organizationId, input.organizationId),
          eq(schema.projectTranslations.projectId, input.projectId),
          eq(schema.projectTranslations.status, "approved"),
          inArray(schema.projectTranslations.id, batch),
        ),
      );
    for (const row of rows) {
      if (!row.sourceText.trim() || !row.targetText.trim()) continue;
      const normalized = normalizeTranslationMemorySourceText(row.sourceText);
      const contextKey = memoryEntryContextKey({ segmentKey: row.key, context: row.context });
      unitsByKey.set([row.targetLocale, normalized, contextKey].join("\0"), {
        sourceLocale,
        targetLocale: row.targetLocale,
        sourceText: row.sourceText,
        normalizedSourceText: normalized,
        targetText: row.targetText,
        provenance: "approved_job",
        reviewStatus: "approved",
        reviewedByUserId: row.reviewedByUserId,
        reviewedAt: row.reviewedAt,
        externalKey: `${row.translationKeyId}:${row.targetLocale}`,
        metadata: {
          projectId: input.projectId,
          sourcePath: row.sourcePath,
          segmentKey: row.key,
          ...(row.context ? { context: row.context } : {}),
          translationId: row.translationId,
        },
      });
    }
  }
  const units = [...unitsByKey.values()];
  if (units.length === 0) return 0;

  let written = 0;
  for (const memoryId of memoryIds) {
    for (const batch of chunk(units, APPROVED_MEMORY_WRITE_BATCH_SIZE)) {
      // A unit written under an earlier source text keeps its own row but gives up the external
      // key (unique per memory), which the upsert below gives the unit for the current source.
      await database
        .update(schema.memoryEntries)
        .set({ externalKey: null })
        .where(
          and(
            eq(schema.memoryEntries.memoryId, memoryId),
            inArray(
              schema.memoryEntries.externalKey,
              batch.map((unit) => unit.externalKey),
            ),
          ),
        );
      const saved = await database
        .insert(schema.memoryEntries)
        .values(batch.map((unit) => ({ ...unit, memoryId })))
        .onConflictDoUpdate({
          target: [
            schema.memoryEntries.memoryId,
            schema.memoryEntries.sourceLocale,
            schema.memoryEntries.targetLocale,
            schema.memoryEntries.normalizedSourceText,
            schema.memoryEntries.contextKey,
          ],
          set: {
            sourceText: sql`excluded.source_text`,
            targetText: sql`excluded.target_text`,
            provenance: sql`excluded.provenance`,
            reviewStatus: sql`excluded.review_status`,
            // Whoever approved this text also changed the unit, so nobody is named for older text.
            reviewedByUserId: sql`excluded.reviewed_by_user_id`,
            reviewedAt: sql`excluded.reviewed_at`,
            modifiedByUserId: sql`excluded.reviewed_by_user_id`,
            externalKey: sql`excluded.external_key`,
            metadata: sql`excluded.metadata`,
            version: incrementMemoryEntryVersionSql(),
            updatedAt: sql`now()`,
          },
        })
        .returning({ id: schema.memoryEntries.id });
      written += saved.length;
    }
  }
  return written;
}

/**
 * `writeApprovedTranslationsToProjectMemories` inside the approval's transaction, behind a
 * savepoint: a memory failure is rolled back and logged and never fails the approval.
 */
export async function writeApprovedTranslationsToProjectMemoriesSafely(
  tx: DatabaseTransaction,
  input: WriteApprovedTranslationsInput,
): Promise<number> {
  if (input.translationIds.length === 0) return 0;
  try {
    return await tx.transaction((savepoint) =>
      writeApprovedTranslationsToProjectMemories(savepoint, input),
    );
  } catch (error) {
    log.error(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        translations: input.translationIds.length,
        error: error instanceof Error ? error.message : String(error),
      },
      "approved translation memory write failed",
    );
    return 0;
  }
}
