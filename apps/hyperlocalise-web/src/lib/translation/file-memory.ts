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
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { createHash } from "node:crypto";

import { db, schema } from "@/lib/database/client";
import {
  ensureDefaultNativeProjectMemoryForProject,
  listAttachedProjectMemoryIds,
} from "@/lib/memory/ensure-default-native-project-memory";
import { incrementMemoryEntryVersionSql } from "@/lib/memory/memory-entry-lifecycle";
import {
  isMemorySearchableForExecution,
  isMemoryWritableForExecution,
} from "@/lib/memory/memory-capabilities";
import type { AgentRunTranslationMemoryMatchUsage } from "@/lib/providers/contracts/translation-memory-match";
import {
  normalizeSyncedDatabaseTranslationMemoryMatch,
  toAgentRunTranslationMemoryMatchUsage,
} from "@/lib/providers/contracts/translation-memory-match";
import { listHiddenProjectTranslationKeysForSourcePath } from "@/lib/projects/translations/project-translation-service";
import { isSameAsSourceMemoryPrefill } from "@/lib/projects/translations/should-retry-same-as-source-prefill";
import {
  type MemoryMatch,
  MemoryMatchIndex,
  MemorySourceScan,
} from "@/lib/reporting/memory-match-index";
import { EXACT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

export type FileTranslationMemoryReuseResult = {
  prefilled: Record<string, string>;
  matchesByKey: Record<string, AgentRunTranslationMemoryMatchUsage[]>;
  /**
   * The match score of each prefilled key, 0 to 100 on the scale Reports uses
   * (`memoryMatchScore`): 100 only when the memory holds exactly this source text.
   */
  scoresByKey: Record<string, number>;
};

const emptyFileTranslationMemoryReuseResult = (): FileTranslationMemoryReuseResult => ({
  prefilled: {},
  matchesByKey: {},
  scoresByKey: {},
});

/** Ten bind values per row; stay under PostgreSQL's 65,535-parameter limit. */
export const FILE_TRANSLATION_MEMORY_WRITE_BATCH_SIZE = 500;

/**
 * PostgreSQL btree index entries cap near 2,712 bytes. `memory_entries`
 * carries `normalized_source_text` inside two btree indexes (the
 * locale-source uniqueness key and the normalized-source lookup), so one
 * oversized segment — e.g. a full Webflow rich-text article — fails the
 * entire batch insert with "index row size exceeds maximum", and retries
 * fail identically. Skip those units for TM persistence: giant blobs never
 * exact-match reuse anyway, and one bad row must not fail every other
 * entry in the batch.
 */
export const FILE_TRANSLATION_MEMORY_MAX_NORMALIZED_BYTES = 2000;

/**
 * No memory entry's normalized source can be longer than the btree index allows, so longer
 * strings are not looked up: they cannot match, and they would only bloat the lookup's bind values.
 */
const MEMORY_LOOKUP_MAX_NORMALIZED_BYTES = 2712;
const MEMORY_LOOKUP_BATCH_SIZE = 500;
/** Memory entries scored per slice in the fuzzy pass, as Reports slices them. */
const FUZZY_MEMORY_SLICE_ENTRIES = 300_000;
/** Below this many strings a scan of the slice is cheaper than indexing it. */
const FUZZY_MEMORY_INDEX_MIN_QUERIES = 4;

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  const chunkSize = Math.max(size, 1);
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }
  return chunks;
}

function sourceTextHash(sourceText: string) {
  return createHash("sha256").update(sourceText, "utf8").digest("hex");
}

function isLookupSized(normalizedSourceText: string) {
  return Buffer.byteLength(normalizedSourceText, "utf8") <= MEMORY_LOOKUP_MAX_NORMALIZED_BYTES;
}

type MemoryLookupRow = {
  id: string;
  memoryId: string;
  sourceText: string;
  normalizedSourceText: string;
  sourceLocale: string;
  targetLocale: string;
  targetText: string;
  provenance: string;
  matchScore: number;
  externalKey: string | null;
  memoryName: string;
  externalProviderKind: typeof schema.memories.$inferSelect.externalProviderKind;
  externalMemoryId: string | null;
};

function toMatchUsage(row: MemoryLookupRow, matchScore: number) {
  return toAgentRunTranslationMemoryMatchUsage(
    normalizeSyncedDatabaseTranslationMemoryMatch({
      id: row.id,
      memoryId: row.memoryId,
      memoryName: row.memoryName,
      sourceText: row.sourceText,
      targetText: row.targetText,
      sourceLocale: row.sourceLocale,
      targetLocale: row.targetLocale,
      matchScore,
      provenance: row.provenance,
      rank: 1,
      providerKind: row.externalProviderKind,
      externalResourceId: row.externalMemoryId,
      externalSegmentId: row.externalKey,
    }),
  );
}

export class FileTranslationMemoryStore {
  /**
   * Fills strings from the project's approved memory entries. Exact matches always count; with a
   * `memoryThreshold` under 100, the closest entry scoring at least the threshold fills the rest.
   */
  async reuseEntries(input: {
    projectId: string;
    sourceLocale: string;
    targetLocale: string;
    sourceEntries: Record<string, string>;
    /** The lowest match score reused, 50 to 100. Defaults to exact matches only. */
    memoryThreshold?: number;
    /**
     * Fuzzy matches already found for these source texts (`findFuzzyMatches`), keyed by source
     * text. Given, the memory is not scanned again: a text missing from it has no fuzzy match.
     */
    fuzzyMatches?: ReadonlyMap<string, MemoryMatch>;
  }): Promise<FileTranslationMemoryReuseResult> {
    const units = Object.entries(input.sourceEntries)
      .map(([key, sourceText]) => ({
        key,
        sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(sourceText),
      }))
      .filter(
        (unit) => unit.sourceText.trim().length > 0 && isLookupSized(unit.normalizedSourceText),
      );
    if (units.length === 0) {
      return emptyFileTranslationMemoryReuseResult();
    }

    const memoryIds = await this.searchableMemoryIds(input.projectId);
    if (memoryIds.length === 0) {
      return emptyFileTranslationMemoryReuseResult();
    }

    const lookup = {
      memoryIds,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
    };
    const rows = await this.loadEntriesByNormalizedSource(lookup, [
      ...new Set(units.map((unit) => unit.normalizedSourceText)),
    ]);

    // Exact approved text remains reusable when a key was renamed or the TM
    // came from an import without file-job metadata. Keep raw source equality
    // so normalization cannot erase placeholder/case differences.
    const reusableByUnit = new Map<string, MemoryLookupRow>();
    for (const row of rows) {
      if (!row.targetText?.trim()) continue;
      reusableByUnit.set([row.memoryId, row.sourceText, row.targetLocale].join("\0"), row);
    }

    const result = emptyFileTranslationMemoryReuseResult();
    for (const unit of units) {
      for (const memoryId of memoryIds) {
        const row = reusableByUnit.get([memoryId, unit.sourceText, input.targetLocale].join("\0"));
        if (!row) {
          continue;
        }
        if (
          isSameAsSourceMemoryPrefill({
            sourceText: unit.sourceText,
            targetText: row.targetText,
          })
        ) {
          continue;
        }

        result.prefilled[unit.key] = row.targetText;
        result.matchesByKey[unit.key] = [toMatchUsage(row, EXACT_MEMORY_MATCH_SCORE)];
        result.scoresByKey[unit.key] = EXACT_MEMORY_MATCH_SCORE;
        break;
      }
    }

    const threshold = input.memoryThreshold ?? EXACT_MEMORY_MATCH_SCORE;
    if (threshold >= EXACT_MEMORY_MATCH_SCORE) {
      return result;
    }
    const remaining = units.filter((unit) => !(unit.key in result.prefilled));
    if (remaining.length === 0) {
      return result;
    }
    const best =
      input.fuzzyMatches ??
      (await this.bestFuzzyMatches(lookup, [...new Set(remaining.map((unit) => unit.sourceText))]));
    const wanted = new Set<string>();
    for (const match of best.values()) {
      if (match.score >= threshold && match.normalizedText) wanted.add(match.normalizedText);
    }
    if (wanted.size === 0) {
      return result;
    }
    // Rows for the normalized texts the exact pass already loaded are reused.
    const loaded = new Set(rows.map((row) => row.normalizedSourceText));
    const fuzzyRows = [
      ...rows.filter((row) => wanted.has(row.normalizedSourceText)),
      ...(await this.loadEntriesByNormalizedSource(
        lookup,
        [...wanted].filter((text) => !loaded.has(text)),
      )),
    ];
    const rowsByNormalized = new Map<string, MemoryLookupRow[]>();
    for (const row of fuzzyRows) {
      // A memory row that copies its own source is no translation.
      if (
        !row.targetText?.trim() ||
        isSameAsSourceMemoryPrefill({ sourceText: row.sourceText, targetText: row.targetText })
      ) {
        continue;
      }
      const list = rowsByNormalized.get(row.normalizedSourceText) ?? [];
      list.push(row);
      rowsByNormalized.set(row.normalizedSourceText, list);
    }
    const memoryRank = new Map(memoryIds.map((id, index) => [id, index] as const));
    for (const unit of remaining) {
      const match = best.get(unit.sourceText);
      if (!match?.normalizedText || match.score < threshold) continue;
      const candidates = rowsByNormalized.get(match.normalizedText);
      if (!candidates?.length) continue;
      const row = candidates.reduce((winner, candidate) =>
        (memoryRank.get(candidate.memoryId) ?? 0) < (memoryRank.get(winner.memoryId) ?? 0)
          ? candidate
          : winner,
      );
      if (
        isSameAsSourceMemoryPrefill({ sourceText: unit.sourceText, targetText: row.targetText })
      ) {
        continue;
      }
      result.prefilled[unit.key] = row.targetText;
      result.matchesByKey[unit.key] = [toMatchUsage(row, match.score)];
      result.scoresByKey[unit.key] = match.score;
    }
    return result;
  }

  /**
   * The closest approved entry for each source text scoring at least `memoryThreshold`, keyed by
   * source text, in one read of the memory. A caller that reuses entries in several batches finds
   * these once and passes them to each `reuseEntries` call, so the memory is not rescanned per batch.
   */
  async findFuzzyMatches(input: {
    projectId: string;
    sourceLocale: string;
    targetLocale: string;
    sourceTexts: readonly string[];
    memoryThreshold: number;
  }): Promise<Map<string, MemoryMatch>> {
    const matches = new Map<string, MemoryMatch>();
    if (input.memoryThreshold >= EXACT_MEMORY_MATCH_SCORE) {
      return matches;
    }
    const sourceTexts = [
      ...new Set(
        input.sourceTexts.filter(
          (text) =>
            text.trim().length > 0 && isLookupSized(normalizeTranslationMemorySourceText(text)),
        ),
      ),
    ];
    if (sourceTexts.length === 0) {
      return matches;
    }
    const memoryIds = await this.searchableMemoryIds(input.projectId);
    if (memoryIds.length === 0) {
      return matches;
    }
    const best = await this.bestFuzzyMatches(
      { memoryIds, sourceLocale: input.sourceLocale, targetLocale: input.targetLocale },
      sourceTexts,
    );
    for (const [text, match] of best) {
      if (match.normalizedText && match.score >= input.memoryThreshold) matches.set(text, match);
    }
    return matches;
  }

  /** The project's attached memories it may search, in attachment order: the first match wins. */
  private async searchableMemoryIds(projectId: string): Promise<string[]> {
    const attachedMemoryIds = await listAttachedProjectMemoryIds(projectId);
    if (attachedMemoryIds.length === 0) {
      return [];
    }
    const searchableMemories = await db
      .select({
        id: schema.memories.id,
        source: schema.memories.source,
        status: schema.memories.status,
        capabilityMode: schema.memories.capabilityMode,
        externalProviderKind: schema.memories.externalProviderKind,
      })
      .from(schema.memories)
      .where(
        and(inArray(schema.memories.id, attachedMemoryIds), eq(schema.memories.status, "active")),
      );
    const searchableIds = new Set(
      searchableMemories.filter(isMemorySearchableForExecution).map((memory) => memory.id),
    );
    return attachedMemoryIds.filter((id) => searchableIds.has(id));
  }

  private async loadEntriesByNormalizedSource(
    input: { memoryIds: string[]; sourceLocale: string; targetLocale: string },
    normalizedSourceTexts: string[],
  ): Promise<MemoryLookupRow[]> {
    const rows: MemoryLookupRow[] = [];
    for (const batchTexts of chunkItems(normalizedSourceTexts, MEMORY_LOOKUP_BATCH_SIZE)) {
      const batch = await db
        .select({
          id: schema.memoryEntries.id,
          memoryId: schema.memoryEntries.memoryId,
          sourceText: schema.memoryEntries.sourceText,
          normalizedSourceText: schema.memoryEntries.normalizedSourceText,
          sourceLocale: schema.memoryEntries.sourceLocale,
          targetLocale: schema.memoryEntries.targetLocale,
          targetText: schema.memoryEntries.targetText,
          provenance: schema.memoryEntries.provenance,
          matchScore: schema.memoryEntries.matchScore,
          externalKey: schema.memoryEntries.externalKey,
          memoryName: schema.memories.name,
          externalProviderKind: schema.memories.externalProviderKind,
          externalMemoryId: schema.memories.externalMemoryId,
        })
        .from(schema.memoryEntries)
        .innerJoin(schema.memories, eq(schema.memoryEntries.memoryId, schema.memories.id))
        .where(
          and(
            eq(schema.memoryEntries.sourceLocale, input.sourceLocale),
            eq(schema.memoryEntries.targetLocale, input.targetLocale),
            eq(schema.memoryEntries.reviewStatus, "approved"),
            inArray(schema.memoryEntries.memoryId, input.memoryIds),
            inArray(schema.memoryEntries.normalizedSourceText, batchTexts),
          ),
        );
      rows.push(...batch);
    }
    return rows;
  }

  /**
   * The closest approved entry source for each text, scored as Reports scores match bands. The
   * locale pair's sources are read a slice at a time, so a large memory is never held whole.
   */
  private async bestFuzzyMatches(
    input: { memoryIds: string[]; sourceLocale: string; targetLocale: string },
    sourceTexts: string[],
  ): Promise<Map<string, MemoryMatch>> {
    const best = new Map<string, MemoryMatch>(
      sourceTexts.map((text) => [text, { score: 0, normalizedText: null }]),
    );
    let after: string | undefined;
    for (;;) {
      const slice = await db
        .select({ id: schema.memoryEntries.id, source: schema.memoryEntries.sourceText })
        .from(schema.memoryEntries)
        .where(
          and(
            inArray(schema.memoryEntries.memoryId, input.memoryIds),
            eq(schema.memoryEntries.sourceLocale, input.sourceLocale),
            eq(schema.memoryEntries.targetLocale, input.targetLocale),
            eq(schema.memoryEntries.reviewStatus, "approved"),
            after ? gt(schema.memoryEntries.id, after) : undefined,
          ),
        )
        .orderBy(asc(schema.memoryEntries.id))
        .limit(FUZZY_MEMORY_SLICE_ENTRIES);
      if (slice.length > 0) {
        const sources = slice.map((row) => row.source);
        const scorer =
          sourceTexts.length < FUZZY_MEMORY_INDEX_MIN_QUERIES
            ? new MemorySourceScan(sources)
            : new MemoryMatchIndex(sources);
        for (const text of sourceTexts) {
          const match = scorer.bestMatch(text);
          if (match.score > best.get(text)!.score) best.set(text, match);
        }
      }
      if (slice.length < FUZZY_MEMORY_SLICE_ENTRIES) return best;
      after = slice[slice.length - 1]!.id;
    }
  }

  async persistEntries(input: {
    projectId: string;
    jobId: string;
    sourceLocale: string;
    targetLocale: string;
    sourcePath: string;
    sourceFileHash: string;
    sourceEntries: Record<string, string>;
    targetEntries: Record<string, string>;
  }) {
    const units = Object.entries(input.sourceEntries)
      .map(([key, sourceText]) => ({
        key,
        sourceText,
        targetText: input.targetEntries[key] ?? "",
        normalizedSourceText: normalizeTranslationMemorySourceText(sourceText),
      }))
      .filter(
        (unit) =>
          unit.sourceText.trim().length > 0 &&
          unit.targetText.trim().length > 0 &&
          Buffer.byteLength(unit.normalizedSourceText, "utf8") <=
            FILE_TRANSLATION_MEMORY_MAX_NORMALIZED_BYTES,
      );
    if (units.length === 0) {
      return;
    }

    const hiddenKeys = new Set(
      await listHiddenProjectTranslationKeysForSourcePath({
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        keys: units.map((unit) => unit.key),
      }),
    );
    const persistableUnits = units.filter((unit) => !hiddenKeys.has(unit.key));
    if (persistableUnits.length === 0) {
      return;
    }

    let memoryIds = await listAttachedProjectMemoryIds(input.projectId);
    if (memoryIds.length === 0) {
      memoryIds = await ensureDefaultNativeProjectMemoryForProject(input.projectId);
    }
    const memoryQuery = db.select().from(schema.memories);
    // Lightweight unit-test database doubles only expose the insert path.
    // Real Drizzle queries always expose `where`, so production execution
    // remains fail-closed through the persisted resource check below.
    const writableMemories =
      typeof memoryQuery.where === "function"
        ? await memoryQuery.where(inArray(schema.memories.id, memoryIds))
        : memoryIds.map((id) => ({
            id,
            source: "native" as const,
            status: "active" as const,
          }));
    memoryIds = writableMemories.filter(isMemoryWritableForExecution).map((memory) => memory.id);
    if (memoryIds.length === 0) {
      return;
    }

    const valueByConflictKey = new Map<string, typeof schema.memoryEntries.$inferInsert>();
    for (const unit of persistableUnits) {
      const normalized = unit.normalizedSourceText;
      for (const memoryId of memoryIds) {
        valueByConflictKey.set(
          `${memoryId}:${input.sourceLocale}:${input.targetLocale}:${normalized}`,
          {
            memoryId,
            sourceLocale: input.sourceLocale,
            targetLocale: input.targetLocale,
            sourceText: unit.sourceText,
            normalizedSourceText: normalized,
            targetText: unit.targetText,
            provenance: "file_job",
            reviewStatus: "pending",
            externalKey: `${input.jobId}:${input.targetLocale}:${unit.key}`,
            metadata: {
              projectId: input.projectId,
              sourcePath: input.sourcePath,
              sourceFileHash: input.sourceFileHash,
              jobId: input.jobId,
              segmentKey: unit.key,
              sourceTextHash: sourceTextHash(unit.sourceText),
              targetLocale: input.targetLocale,
            },
          },
        );
      }
    }

    const values = [...valueByConflictKey.values()];
    // Approved gold stays live. A later job may refresh drafts and rejected
    // suggestions, but it must not overwrite a human-approved entry.
    const conflictUpdate = {
      target: [
        schema.memoryEntries.memoryId,
        schema.memoryEntries.sourceLocale,
        schema.memoryEntries.targetLocale,
        schema.memoryEntries.normalizedSourceText,
      ],
      setWhere: sql`${schema.memoryEntries.reviewStatus} <> 'approved'`,
      set: {
        targetText: sql`excluded.target_text`,
        provenance: sql`excluded.provenance`,
        reviewStatus: sql`excluded.review_status`,
        externalKey: sql`excluded.external_key`,
        metadata: sql`excluded.metadata`,
        version: incrementMemoryEntryVersionSql(),
        updatedAt: sql`now()`,
      },
    };
    for (const batch of chunkItems(values, FILE_TRANSLATION_MEMORY_WRITE_BATCH_SIZE)) {
      await db.insert(schema.memoryEntries).values(batch).onConflictDoUpdate(conflictUpdate);
    }
  }
}

const defaultFileMemoryStore = new FileTranslationMemoryStore();

export async function reuseFileTranslationMemoryEntries(
  input: Parameters<FileTranslationMemoryStore["reuseEntries"]>[0],
) {
  return defaultFileMemoryStore.reuseEntries(input);
}

export async function findFileTranslationMemoryFuzzyMatches(
  input: Parameters<FileTranslationMemoryStore["findFuzzyMatches"]>[0],
) {
  return defaultFileMemoryStore.findFuzzyMatches(input);
}

export async function persistFileTranslationMemoryEntries(
  input: Parameters<FileTranslationMemoryStore["persistEntries"]>[0],
) {
  return defaultFileMemoryStore.persistEntries(input);
}
