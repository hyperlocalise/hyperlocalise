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
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import {
  searchGlossaryConcordance,
  shouldIncludeAttachedGlossary,
} from "@/lib/glossary/glossary-concordance";
import {} from "@/lib/security/provider-credential-crypto";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import type { TranslationMemoryMatchResolution } from "@/lib/providers/contracts/translation-memory-matcher";
import {
  mergeTranslationMemoryMatches,
  normalizeSyncedDatabaseTranslationMemoryMatch,
  type NormalizedTranslationMemoryMatch,
} from "@/lib/providers/contracts/translation-memory-match";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";
import type { MemoryLocaleFallback } from "@/lib/database/schema/translation-memory";
import { LOWEST_BAND_SCORE, memoryMatchScore } from "@/lib/reporting/memory-match-index";
import {
  memoryEntryContextKey,
  type MemoryUnitContext,
} from "@/lib/translation/memory-entry-context";
import {
  EXACT_MEMORY_MATCH_SCORE,
  IN_CONTEXT_MEMORY_MATCH_SCORE,
  penalizedMemoryMatchScore,
} from "@/lib/translation/memory-match-score";
import { withoutSwappableParts } from "@/lib/translation/adapt-memory-translation";
import { buildTranslationMemoryTsQuery } from "@/lib/translation/translation-memory-ts-query";

const memoryLogger = createLogger("translation-memory-matches");

export { shouldIncludeAttachedGlossary };
export { buildGlossaryTsQuery } from "@/lib/glossary/glossary";
export { buildTranslationMemoryTsQuery };

type ConcordanceQuery = {
  projectId: string;
  organizationId?: string;
  providerKind?: ExternalTmsProviderKind;
  sourceLocale: string;
  targetLocales: string[];
  sourceText: string;
  /**
   * The string's key and context note. An exact match whose memory unit was translated in the
   * same context scores 101 (in context).
   */
  sourceContext?: MemoryUnitContext;
  limit?: number;
  /**
   * Also return memory entries pending review, flagged `needsReview`. Only the content editor
   * sets this: a translator may reuse imported memory there, while AI translation, QA and
   * pre-translation keep to approved entries. Each memory's suggestion settings apply too: its
   * minimum score, its penalty for drafts and its fallback languages.
   */
  includePendingReview?: boolean;
  /** Whether the person may read a fallback language. Without it, no match is borrowed. */
  canReadFallbackLocale?: (locale: string) => boolean;
};

abstract class ConcordancePipeline<TAttached, TMatch> {
  protected abstract loadAttached(projectId: string): Promise<TAttached[]>;
  protected abstract loadSynced(query: ConcordanceQuery, attached: TAttached[]): Promise<TMatch[]>;
  protected abstract coverageKey(attached: TAttached, targetLocale: string): string | null;
  protected abstract matchCoverageKey(match: TMatch): string;
  protected abstract filterLiveSearchable(
    attached: TAttached[],
    query: ConcordanceQuery,
    syncedCoveredKeys: Set<string>,
    resolution: unknown,
  ): TAttached[];
  protected abstract searchLive(
    input: ConcordanceQuery & {
      attached: TAttached[];
      syncedCoveredKeys: Set<string>;
      organizationId: string;
      providerKind: ExternalTmsProviderKind;
      resolution: unknown;
    },
  ): Promise<TMatch[]>;
  protected abstract merge(matches: TMatch[], limit: number): TMatch[];
  protected abstract getResolution(input: ConcordanceQuery): unknown;

  async search(input: ConcordanceQuery): Promise<TMatch[]> {
    const limit = input.limit ?? this.defaultLimit();
    const attached = await this.loadAttached(input.projectId);
    if (attached.length === 0) {
      return [];
    }

    const syncedMatches = await this.loadSynced(input, attached);
    const syncedCoveredKeys = new Set(syncedMatches.map((match) => this.matchCoverageKey(match)));

    const resolution = this.getResolution(input);
    const organizationId = await this.resolveOrganizationId(input);
    const providerKind = input.providerKind ?? (await this.resolveProviderKind(input));

    const liveSearchAttached = this.filterLiveSearchable(
      attached,
      input,
      syncedCoveredKeys,
      resolution,
    );

    if (
      liveSearchAttached.length === 0 ||
      !organizationId ||
      !providerKind ||
      resolution === undefined
    ) {
      return this.merge(syncedMatches, limit);
    }

    let liveMatches: TMatch[] = [];
    try {
      liveMatches = await this.searchLive({
        ...input,
        attached: liveSearchAttached,
        syncedCoveredKeys,
        organizationId,
        providerKind,
        resolution,
      });
    } catch (error) {
      this.logLiveSearchFailure(error, input, organizationId, providerKind);
      return this.merge(syncedMatches, limit);
    }

    return this.merge([...syncedMatches, ...liveMatches], limit);
  }

  protected defaultLimit(): number {
    return 20;
  }

  protected logLiveSearchFailure(
    error: unknown,
    input: ConcordanceQuery,
    organizationId: string,
    providerKind: ExternalTmsProviderKind,
  ): void {
    memoryLogger.error(
      { err: error, projectId: input.projectId, organizationId, providerKind },
      "Live concordance search failed; returning synced matches only",
    );
  }

  private async resolveOrganizationId(query: ConcordanceQuery): Promise<string | undefined> {
    if (query.organizationId) {
      return query.organizationId;
    }

    const [project] = await db
      .select({ organizationId: schema.projects.organizationId })
      .from(schema.projects)
      .where(eq(schema.projects.id, query.projectId))
      .limit(1);

    return project?.organizationId;
  }

  private async resolveProviderKind(
    query: ConcordanceQuery,
  ): Promise<ExternalTmsProviderKind | undefined> {
    if (query.providerKind) {
      return query.providerKind;
    }

    const [project] = await db
      .select({ externalProviderKind: schema.projects.externalProviderKind })
      .from(schema.projects)
      .where(eq(schema.projects.id, query.projectId))
      .limit(1);

    return project?.externalProviderKind ?? undefined;
  }
}

async function loadExternalTmsProject(input: {
  organizationId: string;
  projectId: string;
  providerKind: ExternalTmsProviderKind;
}) {
  const [project] = await db
    .select({
      id: schema.projects.id,
      organizationId: schema.projects.organizationId,
      externalProjectId: schema.projects.externalProjectId,
      externalProviderCredentialId: schema.projects.externalProviderCredentialId,
      externalProviderKind: schema.projects.externalProviderKind,
      providerMetadata: schema.projects.providerMetadata,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.externalProviderKind, input.providerKind),
        eq(schema.projects.source, "external_tms"),
      ),
    )
    .limit(1);

  return project ?? null;
}

type AttachedMemoryRecord = {
  id: string;
  name: string;
  source: (typeof schema.projectSourceEnum.enumValues)[number];
  capabilityMode: (typeof schema.externalTmsMemoryCapabilityModeEnum.enumValues)[number] | null;
  externalProviderKind: ExternalTmsProviderKind | null;
  externalMemoryId: string | null;
  externalProviderCredentialId: string | null;
  externalProjectId: string | null;
  /** Points taken off this memory's match scores in the project. */
  matchPenalty: number;
  /** Points taken off a match from an entry that is not approved, on top. */
  draftPenalty: number;
  /** The lowest score the editor suggests a match at. */
  suggestionMinScore: number;
  localeFallbacks: MemoryLocaleFallback[];
};

/** How many entries with the string's words are scored, of which the best are kept. */
const FUZZY_CANDIDATE_LIMIT = 100;

class TranslationMemoryConcordancePipeline extends ConcordancePipeline<
  AttachedMemoryRecord,
  NormalizedTranslationMemoryMatch
> {
  protected defaultLimit() {
    return 10;
  }

  /**
   * For the content editor, a string with no match borrows from the fallback languages of its
   * memories. go-svc does not, because its callers have no way to say which language a match is in.
   */
  async search(input: ConcordanceQuery) {
    const matches = await super.search(input);
    const { canReadFallbackLocale } = input;
    if (matches.length > 0 || !input.includePendingReview || !canReadFallbackLocale) {
      return matches;
    }
    const memoriesByFallback = new Map<string, AttachedMemoryRecord[]>();
    for (const memory of await this.loadAttached(input.projectId)) {
      const fallback = memory.localeFallbacks.find(
        (rule) =>
          rule.enabled && rule.locales.some((locale) => input.targetLocales.includes(locale)),
      )?.fallbackLocale;
      if (memory.source !== "native" || !fallback || !canReadFallbackLocale(fallback)) {
        continue;
      }
      memoriesByFallback.set(fallback, [...(memoriesByFallback.get(fallback) ?? []), memory]);
    }
    const borrowed: NormalizedTranslationMemoryMatch[] = [];
    for (const [locale, memories] of memoriesByFallback) {
      borrowed.push(...(await this.loadSynced({ ...input, targetLocales: [locale] }, memories)));
    }
    return this.merge(borrowed, input.limit ?? this.defaultLimit());
  }

  protected getResolution(input: ConcordanceQuery) {
    return (input as MemoryConcordanceQuery).translationMemoryMatchResolution;
  }

  protected logLiveSearchFailure(
    error: unknown,
    input: ConcordanceQuery,
    organizationId: string,
    providerKind: ExternalTmsProviderKind,
  ) {
    memoryLogger.error(
      { err: error, projectId: input.projectId, organizationId, providerKind },
      "Live translation memory search failed; returning synced matches only",
    );
  }

  protected async loadAttached(projectId: string) {
    return db
      .select({
        id: schema.memories.id,
        name: schema.memories.name,
        source: schema.memories.source,
        capabilityMode: schema.memories.capabilityMode,
        externalProviderKind: schema.memories.externalProviderKind,
        externalMemoryId: schema.memories.externalMemoryId,
        externalProviderCredentialId: schema.memories.externalProviderCredentialId,
        externalProjectId: schema.memories.externalProjectId,
        matchPenalty: schema.projectMemories.matchPenalty,
        draftPenalty: schema.memories.draftPenalty,
        suggestionMinScore: schema.memories.suggestionMinScore,
        localeFallbacks: schema.memories.localeFallbacks,
      })
      .from(schema.projectMemories)
      .innerJoin(schema.memories, eq(schema.projectMemories.memoryId, schema.memories.id))
      .where(eq(schema.projectMemories.projectId, projectId))
      .orderBy(
        asc(schema.projectMemories.priority),
        asc(schema.projectMemories.createdAt),
        asc(schema.memories.id),
      );
  }

  protected async loadSynced(query: ConcordanceQuery, attached: AttachedMemoryRecord[]) {
    const searchableMemoryIds = attached
      .filter((memory) => memory.capabilityMode !== "reference_only")
      .map((memory) => memory.id);

    if (searchableMemoryIds.length === 0) {
      return [];
    }

    const memoryById = new Map(attached.map((memory) => [memory.id, memory]));
    const memoryRank = new Map(attached.map((memory, index) => [memory.id, index]));
    const normalized = normalizeTranslationMemorySourceText(query.sourceText);
    const matchableReviewStatuses: Array<"approved" | "pending"> = query.includePendingReview
      ? ["approved", "pending"]
      : ["approved"];
    const limit = query.limit ?? 10;

    const exactMatches = await db
      .select({
        id: schema.memoryEntries.id,
        memoryId: schema.memoryEntries.memoryId,
        sourceText: schema.memoryEntries.sourceText,
        targetText: schema.memoryEntries.targetText,
        sourceLocale: schema.memoryEntries.sourceLocale,
        targetLocale: schema.memoryEntries.targetLocale,
        provenance: schema.memoryEntries.provenance,
        contextKey: schema.memoryEntries.contextKey,
        externalKey: schema.memoryEntries.externalKey,
        reviewStatus: schema.memoryEntries.reviewStatus,
      })
      .from(schema.memoryEntries)
      .where(
        and(
          inArray(schema.memoryEntries.memoryId, searchableMemoryIds),
          eq(schema.memoryEntries.normalizedSourceText, normalized),
          eq(schema.memoryEntries.sourceLocale, query.sourceLocale),
          inArray(schema.memoryEntries.targetLocale, query.targetLocales),
          inArray(schema.memoryEntries.reviewStatus, matchableReviewStatuses),
        ),
      )
      .limit(limit);

    // Fuzzy matches follow an exact one too, so a translator sees the near variants beside it.
    // The full-text search finds the exact entries again, so it asks for that many more.
    const fuzzyMatches =
      exactMatches.length >= limit
        ? []
        : await (async () => {
            // An entry with other numbers or tags is a match too, so only the words are searched.
            const tsQuery = buildTranslationMemoryTsQuery(withoutSwappableParts(query.sourceText));
            if (!tsQuery) {
              return [];
            }

            return (
              db
                .select({
                  id: schema.memoryEntries.id,
                  memoryId: schema.memoryEntries.memoryId,
                  sourceText: schema.memoryEntries.sourceText,
                  targetText: schema.memoryEntries.targetText,
                  sourceLocale: schema.memoryEntries.sourceLocale,
                  targetLocale: schema.memoryEntries.targetLocale,
                  provenance: schema.memoryEntries.provenance,
                  contextKey: schema.memoryEntries.contextKey,
                  externalKey: schema.memoryEntries.externalKey,
                  reviewStatus: schema.memoryEntries.reviewStatus,
                })
                .from(schema.memoryEntries)
                .where(
                  and(
                    inArray(schema.memoryEntries.memoryId, searchableMemoryIds),
                    eq(schema.memoryEntries.sourceLocale, query.sourceLocale),
                    inArray(schema.memoryEntries.targetLocale, query.targetLocales),
                    inArray(schema.memoryEntries.reviewStatus, matchableReviewStatuses),
                    sql`${schema.memoryEntries.searchVector} @@ to_tsquery('simple', ${tsQuery})`,
                  ),
                )
                // They all have the string's words, so the closest in length are the best matches.
                .orderBy(
                  sql`abs(char_length(${schema.memoryEntries.sourceText}) - ${query.sourceText.length}::int)`,
                  desc(
                    sql`ts_rank(${schema.memoryEntries.searchVector}, to_tsquery('simple', ${tsQuery}))`,
                  ),
                  schema.memoryEntries.id,
                )
                .limit(FUZZY_CANDIDATE_LIMIT + exactMatches.length)
            );
          })();
    const exactIds = new Set(exactMatches.map((entry) => entry.id));
    const dbMatches = [...exactMatches, ...fuzzyMatches.filter((entry) => !exactIds.has(entry.id))];

    // The score is how close the entry's source is to this string's (`memoryMatchScore`), the
    // same scale pre-translation and Reports use, not the entry's stored quality hint.
    const contextKey = memoryEntryContextKey(query.sourceContext);
    const penaltyOf = (entry: { memoryId: string; reviewStatus: string }) => {
      const memory = memoryById.get(entry.memoryId);
      return (
        (memory?.matchPenalty ?? 0) +
        (entry.reviewStatus === "approved" ? 0 : (memory?.draftPenalty ?? 0))
      );
    };
    const scoreOf = (entry: (typeof dbMatches)[number]) => {
      const score = memoryMatchScore(query.sourceText, entry.sourceText);
      return penalizedMemoryMatchScore(
        score === EXACT_MEMORY_MATCH_SCORE && contextKey && entry.contextKey === contextKey
          ? IN_CONTEXT_MEMORY_MATCH_SCORE
          : score,
        penaltyOf(entry),
      );
    };
    const isSuggested = (entry: { memoryId: string; matchScore: number }) => {
      const minScore = memoryById.get(entry.memoryId)?.suggestionMinScore ?? LOWEST_BAND_SCORE;
      return (
        !query.includePendingReview || minScore <= LOWEST_BAND_SCORE || entry.matchScore >= minScore
      );
    };
    // Equal scores rank an approved entry above one pending review, then the memory that comes first
    // in the project's order, as pre-translation picks. Beside an exact match, an
    // entry that shares words but scores under the lowest band (0) is only noise.
    const scored = dbMatches
      .map((entry) => ({ ...entry, matchScore: scoreOf(entry) }))
      .filter((entry) => exactIds.size === 0 || exactIds.has(entry.id) || entry.matchScore > 0)
      .filter(isSuggested)
      .toSorted(
        (left, right) =>
          right.matchScore - left.matchScore ||
          Number(left.reviewStatus !== "approved") - Number(right.reviewStatus !== "approved") ||
          memoryRank.get(left.memoryId)! - memoryRank.get(right.memoryId)!,
      )
      .slice(0, limit);

    return scored.map((entry) => {
      const memory = memoryById.get(entry.memoryId);
      return normalizeSyncedDatabaseTranslationMemoryMatch({
        id: entry.id,
        memoryId: entry.memoryId,
        memoryName: memory?.name ?? "Translation memory",
        sourceText: entry.sourceText,
        targetText: entry.targetText,
        sourceLocale: entry.sourceLocale,
        targetLocale: entry.targetLocale,
        matchScore: entry.matchScore,
        provenance: entry.provenance,
        // The best score comes first in the merged list too, not the most repeated words.
        rank: Math.min(entry.matchScore, EXACT_MEMORY_MATCH_SCORE) / EXACT_MEMORY_MATCH_SCORE,
        providerKind: memory?.externalProviderKind ?? null,
        externalResourceId: memory?.externalMemoryId ?? null,
        externalSegmentId: entry.externalKey,
        needsReview: entry.reviewStatus !== "approved",
        matchPenalty: penaltyOf(entry),
      });
    });
  }

  protected coverageKey(memory: AttachedMemoryRecord, targetLocale: string) {
    return `${memory.id}:${targetLocale}`;
  }

  protected matchCoverageKey(match: NormalizedTranslationMemoryMatch) {
    return `${match.memoryId}:${match.targetLocale}`;
  }

  protected filterLiveSearchable(
    attached: AttachedMemoryRecord[],
    query: ConcordanceQuery,
    syncedCoveredKeys: Set<string>,
    resolution: unknown,
  ) {
    if (resolution === undefined) {
      return [];
    }

    const memoryResolution = resolution as TranslationMemoryMatchResolution;
    return attached.filter(
      (memory) =>
        memoryResolution.memorySupportsLiveSearch(memory) &&
        memory.externalProviderKind &&
        query.targetLocales.some((locale) => !syncedCoveredKeys.has(`${memory.id}:${locale}`)),
    );
  }

  protected async searchLive(input: {
    projectId: string;
    sourceLocale: string;
    targetLocales: string[];
    sourceText: string;
    limit?: number;
    attached: AttachedMemoryRecord[];
    syncedCoveredKeys: Set<string>;
    organizationId: string;
    providerKind: ExternalTmsProviderKind;
    resolution: unknown;
    actorUserId?: string | null;
    externalJobUid?: string | null;
  }) {
    const resolution = input.resolution as TranslationMemoryMatchResolution;

    const project = await loadExternalTmsProject({
      organizationId: input.organizationId,
      projectId: input.projectId,
      providerKind: input.providerKind,
    });

    const credentialId =
      project?.externalProviderCredentialId ?? input.attached[0]?.externalProviderCredentialId;
    const externalProjectId = project?.externalProjectId ?? input.attached[0]?.externalProjectId;

    if (!credentialId || !externalProjectId) {
      return [];
    }

    const limit = input.limit ?? 10;
    const liveMatches: NormalizedTranslationMemoryMatch[] = [];

    for (const memory of input.attached) {
      if (!resolution.memorySupportsLiveSearch(memory)) {
        continue;
      }

      for (const targetLocale of input.targetLocales) {
        if (input.syncedCoveredKeys.has(`${memory.id}:${targetLocale}`)) {
          continue;
        }

        const matches = await resolution.searchProviderMemory({
          organizationId: input.organizationId,
          credential: { id: credentialId, providerKind: input.providerKind },
          actorUserId: input.actorUserId,
          externalProjectId,
          memory: {
            id: memory.id,
            name: memory.name,
            externalMemoryId: memory.externalMemoryId,
          },
          sourceLocale: input.sourceLocale,
          targetLocale,
          sourceText: input.sourceText,
          limit,
          externalJobUid: input.externalJobUid,
          providerMetadata: project?.providerMetadata,
        });

        liveMatches.push(...matches.filter((match) => match.targetLocale === targetLocale));
      }
    }

    return liveMatches;
  }

  protected merge(matches: NormalizedTranslationMemoryMatch[], limit: number) {
    return mergeTranslationMemoryMatches(matches, limit);
  }
}

type GlossaryConcordanceQuery = ConcordanceQuery & {
  actorUserId?: string | null;
};

type MemoryConcordanceQuery = ConcordanceQuery & {
  actorUserId?: string | null;
  externalJobUid?: string | null;
  translationMemoryMatchResolution?: TranslationMemoryMatchResolution;
};

export class GlossaryConcordanceService {
  searchForContext(input: GlossaryConcordanceQuery) {
    return searchGlossaryConcordance(input);
  }
}

export class TranslationMemoryConcordanceService {
  private readonly pipeline = new TranslationMemoryConcordancePipeline();

  searchForContext(input: MemoryConcordanceQuery) {
    return this.pipeline.search(input);
  }
}

export async function loadGlossaryMatchesForContext(input: GlossaryConcordanceQuery) {
  return new GlossaryConcordanceService().searchForContext(input);
}

export async function loadTranslationMemoryMatchesForContext(input: MemoryConcordanceQuery) {
  return new TranslationMemoryConcordanceService().searchForContext(input);
}
