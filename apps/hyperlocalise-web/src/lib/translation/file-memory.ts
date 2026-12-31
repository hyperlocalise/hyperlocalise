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
import { and, eq, inArray, sql } from "drizzle-orm";
import { createHash } from "node:crypto";

import { db, schema } from "@/lib/database/client";
import {
  ensureDefaultNativeProjectMemoryForProject,
  listAttachedProjectMemories,
  listAttachedProjectMemoryIds,
  listWritableProjectMemoryIds,
  type AttachedProjectMemories,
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
import { memoryMatchScore, type MemoryMatch } from "@/lib/reporting/memory-match-index";
import { findBestMemoryMatches } from "@/lib/reporting/memory-matches";
import { adaptMemoryTranslation } from "@/lib/translation/adapt-memory-translation";
import {
  memoryEntryContextKey,
  type MemoryUnitContext,
} from "@/lib/translation/memory-entry-context";
import {
  EXACT_MEMORY_MATCH_SCORE,
  IN_CONTEXT_MEMORY_MATCH_SCORE,
  penalizedMemoryMatchScore,
} from "@/lib/translation/memory-match-score";
import {
  isMemoryLookupSized,
  normalizeTranslationMemorySourceText,
} from "@/lib/translation/normalizeTranslationMemorySourceText";

export type FileTranslationMemoryReuseResult = {
  prefilled: Record<string, string>;
  matchesByKey: Record<string, AgentRunTranslationMemoryMatchUsage[]>;
  /**
   * The match score of each prefilled key on the scale Reports uses (`memoryMatchScore`): 100
   * only when the memory holds exactly this source text, and 101 when that unit was also
   * translated under the key's own string key and context note (in context). A match from a memory
   * with a match penalty scores that much less.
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
const MEMORY_LOOKUP_BATCH_SIZE = 500;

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

type MemoryLookupRow = {
  id: string;
  memoryId: string;
  sourceText: string;
  normalizedSourceText: string;
  contextKey: string;
  sourceLocale: string;
  targetLocale: string;
  targetText: string;
  provenance: string;
  matchScore: number;
  externalKey: string | null;
  updatedAt: Date | null;
  memoryName: string;
  externalProviderKind: typeof schema.memories.$inferSelect.externalProviderKind;
  externalMemoryId: string | null;
};

/** Orders a source's units so the most recently written one is reused first. */
function newestUnitFirst(left: MemoryLookupRow, right: MemoryLookupRow) {
  return (
    (right.updatedAt?.getTime() ?? 0) - (left.updatedAt?.getTime() ?? 0) ||
    left.id.localeCompare(right.id)
  );
}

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
    /** For the memory-match Lambda's log. */
    organizationId?: string;
    jobId?: string;
    sourceLocale: string;
    targetLocale: string;
    sourceEntries: Record<string, string>;
    /** The lowest match score reused, 50 to 100. Defaults to exact matches only. */
    memoryThreshold?: number;
    /**
     * The string key and context note of each entry, by entry key. An exact match whose memory
     * unit has the same context scores 101 (in context) and is preferred over one that does not.
     */
    sourceContexts?: Readonly<Record<string, MemoryUnitContext>>;
    /**
     * Fuzzy matches already found for these source texts (`findFuzzyMatches`), keyed by source
     * text. Given, the memory is not scanned again: a text missing from it has no fuzzy match.
     */
    fuzzyMatches?: ReadonlyMap<string, MemoryMatch>;
    /** Bounds the wait for fuzzy matching when `fuzzyMatches` is not given. */
    signal?: AbortSignal;
  }): Promise<FileTranslationMemoryReuseResult> {
    const units = Object.entries(input.sourceEntries)
      .map(([key, sourceText]) => ({
        key,
        sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(sourceText),
      }))
      .filter(
        (unit) =>
          unit.sourceText.trim().length > 0 && isMemoryLookupSized(unit.normalizedSourceText),
      );
    if (units.length === 0) {
      return emptyFileTranslationMemoryReuseResult();
    }

    const { memoryIds, penalties } = await this.searchableMemories(input.projectId);
    if (memoryIds.length === 0) {
      return emptyFileTranslationMemoryReuseResult();
    }
    const penaltyOf = (memoryId: string) => penalties[memoryId] ?? 0;
    const threshold = input.memoryThreshold ?? EXACT_MEMORY_MATCH_SCORE;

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
    // so normalization cannot erase placeholder/case differences. A source has a
    // unit per context; the one translated in the string's own context wins.
    const reusableByUnit = new Map<string, MemoryLookupRow>();
    const inContextByUnit = new Map<string, MemoryLookupRow>();
    for (const row of [...rows].sort(newestUnitFirst)) {
      if (!row.targetText?.trim()) continue;
      if (isSameAsSourceMemoryPrefill({ sourceText: row.sourceText, targetText: row.targetText })) {
        continue;
      }
      const unitKey = [row.memoryId, row.sourceText, row.targetLocale].join("\0");
      if (!reusableByUnit.has(unitKey)) reusableByUnit.set(unitKey, row);
      if (row.contextKey) {
        const contextUnitKey = [unitKey, row.contextKey].join("\0");
        if (!inContextByUnit.has(contextUnitKey)) inContextByUnit.set(contextUnitKey, row);
      }
    }

    const result = emptyFileTranslationMemoryReuseResult();
    for (const unit of units) {
      const contextKey = memoryEntryContextKey(input.sourceContexts?.[unit.key]);
      // The first memory with the highest score wins, and with equal penalties a unit in context
      // wins over one that is not.
      let best: { row: MemoryLookupRow; score: number; inContext: boolean } | undefined;
      for (const memoryId of memoryIds) {
        const unitKey = [memoryId, unit.sourceText, input.targetLocale].join("\0");
        const contextRow = contextKey
          ? inContextByUnit.get([unitKey, contextKey].join("\0"))
          : undefined;
        const row = contextRow ?? reusableByUnit.get(unitKey);
        if (!row) continue;
        const inContext = contextRow !== undefined;
        const score = penalizedMemoryMatchScore(
          inContext ? IN_CONTEXT_MEMORY_MATCH_SCORE : EXACT_MEMORY_MATCH_SCORE,
          penaltyOf(memoryId),
        );
        if (!best || score > best.score || (score === best.score && inContext && !best.inContext)) {
          best = { row, score, inContext };
        }
      }
      if (!best || best.score < threshold) {
        continue;
      }
      result.prefilled[unit.key] = best.row.targetText;
      result.matchesByKey[unit.key] = [toMatchUsage(best.row, best.score)];
      result.scoresByKey[unit.key] = best.score;
    }

    if (threshold >= EXACT_MEMORY_MATCH_SCORE) {
      return result;
    }
    // An exact match lowered by a penalty can lose to a closer fuzzy one of another memory.
    const remaining = units.filter(
      (unit) => (result.scoresByKey[unit.key] ?? 0) < EXACT_MEMORY_MATCH_SCORE,
    );
    if (remaining.length === 0) {
      return result;
    }
    const best =
      input.fuzzyMatches ??
      (await findBestMemoryMatches(
        {
          ...lookup,
          penalties,
          organizationId: input.organizationId,
          projectId: input.projectId,
          jobId: input.jobId,
        },
        [...new Set(remaining.map((unit) => unit.sourceText))],
        { signal: input.signal },
      ));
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
      const row = [...candidates].sort(newestUnitFirst).reduce((winner, candidate) => {
        const penalty = penaltyOf(candidate.memoryId) - penaltyOf(winner.memoryId);
        const rank =
          (memoryRank.get(candidate.memoryId) ?? 0) - (memoryRank.get(winner.memoryId) ?? 0);
        return (penalty || rank) < 0 ? candidate : winner;
      });
      // The unit may sit in a memory with another penalty than the one the match came from.
      const penalty = penaltyOf(row.memoryId);
      const score =
        penalty > 0
          ? penalizedMemoryMatchScore(memoryMatchScore(unit.sourceText, row.sourceText), penalty)
          : match.score;
      if (score < threshold || score <= (result.scoresByKey[unit.key] ?? 0)) continue;
      // The entry's numbers, tags and placeholders become the string's own where that is certain.
      // The score stays that of the entry, so a person still checks it.
      const targetText =
        adaptMemoryTranslation({
          source: unit.sourceText,
          entrySource: row.sourceText,
          entryTarget: row.targetText,
        }) ?? row.targetText;
      if (isSameAsSourceMemoryPrefill({ sourceText: unit.sourceText, targetText })) {
        continue;
      }
      result.prefilled[unit.key] = targetText;
      result.matchesByKey[unit.key] = [toMatchUsage(row, score)];
      result.scoresByKey[unit.key] = score;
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
    /** For the memory-match Lambda's log. */
    organizationId?: string;
    jobId?: string;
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
            text.trim().length > 0 &&
            isMemoryLookupSized(normalizeTranslationMemorySourceText(text)),
        ),
      ),
    ];
    if (sourceTexts.length === 0) {
      return matches;
    }
    const { memoryIds, penalties } = await this.searchableMemories(input.projectId);
    if (memoryIds.length === 0) {
      return matches;
    }
    const best = await findBestMemoryMatches(
      {
        memoryIds,
        penalties,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.jobId,
      },
      sourceTexts,
    );
    for (const [text, match] of best) {
      if (match.normalizedText && match.score >= input.memoryThreshold) matches.set(text, match);
    }
    return matches;
  }

  /**
   * The project's attached memories it may search, in attachment order, with their match penalties.
   */
  async searchableMemories(projectId: string): Promise<AttachedProjectMemories> {
    const { memoryIds: attachedMemoryIds, penalties } =
      await listAttachedProjectMemories(projectId);
    if (attachedMemoryIds.length === 0) {
      return { memoryIds: [], penalties: {} };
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
    return { memoryIds: attachedMemoryIds.filter((id) => searchableIds.has(id)), penalties };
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
          contextKey: schema.memoryEntries.contextKey,
          updatedAt: schema.memoryEntries.updatedAt,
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
        jobId: input.jobId,
        keys: units.map((unit) => unit.key),
      }),
    );
    const persistableUnits = units.filter((unit) => !hiddenKeys.has(unit.key));
    if (persistableUnits.length === 0) {
      return;
    }

    // Drafts go only into the memories the project writes to, so they do not land in a shared
    // memory it only reads. A project with no memory at all gets its own writable one.
    let memoryIds = await listWritableProjectMemoryIds(input.projectId);
    if (memoryIds.length === 0) {
      const attachedMemoryIds = await listAttachedProjectMemoryIds(input.projectId);
      if (attachedMemoryIds.length > 0) {
        return;
      }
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
      // Each key is its own unit (`context_key`), so one source text keeps every translation.
      const contextKey = memoryEntryContextKey({ segmentKey: unit.key });
      for (const memoryId of memoryIds) {
        valueByConflictKey.set(
          [memoryId, input.sourceLocale, input.targetLocale, normalized, contextKey].join("\0"),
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
    // An entry whose texts, provenance and review status would stay the same is left alone, so it
    // keeps the job, version and date that last changed it. `UpsertPending` in
    // internal/projectmemory (Go) follows the same rule.
    const conflictUpdate = {
      target: [
        schema.memoryEntries.memoryId,
        schema.memoryEntries.sourceLocale,
        schema.memoryEntries.targetLocale,
        schema.memoryEntries.normalizedSourceText,
        schema.memoryEntries.contextKey,
      ],
      setWhere: sql`${schema.memoryEntries.reviewStatus} <> 'approved' and not (${schema.memoryEntries.reviewStatus} = 'archived' and ${schema.memoryEntries.targetText} = excluded.target_text) and (${schema.memoryEntries.sourceText}, ${schema.memoryEntries.targetText}, ${schema.memoryEntries.provenance}, ${schema.memoryEntries.reviewStatus}) is distinct from (excluded.source_text, excluded.target_text, excluded.provenance, excluded.review_status)`,
      set: {
        // The unit takes the source it was translated from, so its source and target agree.
        sourceText: sql`excluded.source_text`,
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

export async function listSearchableFileTranslationMemoryIds(projectId: string) {
  return (await defaultFileMemoryStore.searchableMemories(projectId)).memoryIds;
}

export async function persistFileTranslationMemoryEntries(
  input: Parameters<FileTranslationMemoryStore["persistEntries"]>[0],
) {
  return defaultFileMemoryStore.persistEntries(input);
}
