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
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import {
  searchGlossaryConcordance,
  shouldIncludeAttachedGlossary,
} from "@/lib/glossary/glossary-concordance";
import {
  decryptProviderCredential,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import type { GlossaryMatchResolution } from "@/lib/providers/contracts/glossary-matcher";
import type { TranslationMemoryMatchResolution } from "@/lib/providers/contracts/translation-memory-matcher";
import {
  toAgentRunGlossaryMatchUsage,
  type AgentRunGlossaryMatchUsage,
} from "@/lib/providers/contracts/glossary-match";
import {
  mergeTranslationMemoryMatches,
  normalizeSyncedDatabaseTranslationMemoryMatch,
  toAgentRunTranslationMemoryMatchUsage,
  type AgentRunTranslationMemoryMatchUsage,
  type NormalizedTranslationMemoryMatch,
} from "@/lib/providers/contracts/translation-memory-match";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";
import { memoryMatchScore } from "@/lib/reporting/memory-match-index";
import {
  memoryEntryContextKey,
  type MemoryUnitContext,
} from "@/lib/translation/memory-entry-context";
import {
  EXACT_MEMORY_MATCH_SCORE,
  IN_CONTEXT_MEMORY_MATCH_SCORE,
} from "@/lib/translation/memory-match-score";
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
   * pre-translation keep to approved entries.
   */
  includePendingReview?: boolean;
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

async function loadProviderCredential(input: {
  organizationId: string;
  providerKind: ExternalTmsProviderKind;
  credentialId: string;
}) {
  const [credential] = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, input.organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, input.providerKind),
        eq(schema.organizationExternalTmsProviderCredentials.id, input.credentialId),
      ),
    )
    .limit(1);

  return credential ?? null;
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
};

class TranslationMemoryConcordancePipeline extends ConcordancePipeline<
  AttachedMemoryRecord,
  NormalizedTranslationMemoryMatch
> {
  protected defaultLimit() {
    return 10;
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
      })
      .from(schema.projectMemories)
      .innerJoin(schema.memories, eq(schema.projectMemories.memoryId, schema.memories.id))
      .where(eq(schema.projectMemories.projectId, projectId));
  }

  protected async loadSynced(query: ConcordanceQuery, attached: AttachedMemoryRecord[]) {
    const searchableMemoryIds = attached
      .filter((memory) => memory.capabilityMode !== "reference_only")
      .map((memory) => memory.id);

    if (searchableMemoryIds.length === 0) {
      return [];
    }

    const memoryById = new Map(attached.map((memory) => [memory.id, memory]));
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
        rank: sql<number>`1`.as("rank"),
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
            const tsQuery = buildTranslationMemoryTsQuery(query.sourceText);
            if (!tsQuery) {
              return [];
            }

            return db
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
                rank: sql<number>`ts_rank(${schema.memoryEntries.searchVector}, to_tsquery('simple', ${tsQuery}))`.as(
                  "rank",
                ),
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
              .orderBy(desc(sql`rank`))
              .limit(limit + exactMatches.length);
          })();
    const exactIds = new Set(exactMatches.map((entry) => entry.id));
    const dbMatches = [
      ...exactMatches,
      ...fuzzyMatches.filter((entry) => !exactIds.has(entry.id)),
    ].slice(0, limit);

    // The score is how close the entry's source is to this string's (`memoryMatchScore`), the
    // same scale pre-translation and Reports use, not the entry's stored quality hint.
    const contextKey = memoryEntryContextKey(query.sourceContext);
    const scoreOf = (entry: { sourceText: string; contextKey: string }) => {
      const score = memoryMatchScore(query.sourceText, entry.sourceText);
      return score === EXACT_MEMORY_MATCH_SCORE && contextKey && entry.contextKey === contextKey
        ? IN_CONTEXT_MEMORY_MATCH_SCORE
        : score;
    };
    // Equal scores rank an approved entry above one pending review. Beside an exact match, an
    // entry that shares words but scores under the lowest band (0) is only noise.
    const scored = dbMatches
      .map((entry) => ({ ...entry, matchScore: scoreOf(entry) }))
      .filter((entry) => exactIds.size === 0 || exactIds.has(entry.id) || entry.matchScore > 0)
      .toSorted(
        (left, right) =>
          right.matchScore - left.matchScore ||
          Number(left.reviewStatus !== "approved") - Number(right.reviewStatus !== "approved"),
      );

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
        rank: entry.rank,
        providerKind: memory?.externalProviderKind ?? null,
        externalResourceId: memory?.externalMemoryId ?? null,
        externalSegmentId: entry.externalKey,
        needsReview: entry.reviewStatus !== "approved",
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
    externalJobUid?: string | null;
  }) {
    const resolution = input.resolution as TranslationMemoryMatchResolution;
    const matcher = resolution.getProviderTranslationMemoryMatcher(input.providerKind);
    if (!matcher) {
      return [];
    }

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

    const credential = await loadProviderCredential({
      organizationId: input.organizationId,
      providerKind: input.providerKind,
      credentialId,
    });
    if (!credential) {
      return [];
    }

    const secretMaterial = unwrapProviderCredentialCrypto(
      decryptProviderCredential({
        algorithm: credential.encryptionAlgorithm,
        keyVersion: credential.keyVersion,
        ciphertext: credential.ciphertext,
        iv: credential.iv,
        authTag: credential.authTag,
      }),
    );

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

        const matches = await matcher({
          organizationId: input.organizationId,
          projectId: input.projectId,
          providerKind: input.providerKind,
          externalProjectId,
          credential,
          secretMaterial,
          memory: {
            id: memory.id,
            name: memory.name,
            externalMemoryId: memory.externalMemoryId,
            capabilityMode: memory.capabilityMode,
          },
          sourceLocale: input.sourceLocale,
          targetLocale,
          sourceText: input.sourceText,
          limit,
          externalJobUid: input.externalJobUid,
          project: project?.providerMetadata
            ? {
                providerMetadata: project.providerMetadata,
                externalProjectId,
              }
            : undefined,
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
  glossaryMatchResolution?: GlossaryMatchResolution;
  actorUserId?: string | null;
};

type MemoryConcordanceQuery = ConcordanceQuery & {
  externalJobUid?: string | null;
  translationMemoryMatchResolution?: TranslationMemoryMatchResolution;
};

export class GlossaryConcordanceService {
  searchForContext(input: GlossaryConcordanceQuery) {
    return searchGlossaryConcordance(input);
  }

  async collectUsageForUnits(input: {
    projectId: string;
    organizationId: string;
    providerKind?: ExternalTmsProviderKind;
    sourceLocale: string;
    targetLocales: string[];
    units: Array<{ externalStringId: string; key: string; sourceText: string }>;
    maxUnits?: number;
    glossaryMatchResolution?: GlossaryMatchResolution;
    actorUserId?: string | null;
  }) {
    const sample = input.units
      .filter((unit) => unit.sourceText.trim().length > 0)
      .slice(0, input.maxUnits ?? 5);

    const usage: Array<{
      externalStringId: string;
      key: string;
      matches: AgentRunGlossaryMatchUsage[];
    }> = [];

    for (const unit of sample) {
      const matches = await this.searchForContext({
        projectId: input.projectId,
        organizationId: input.organizationId,
        providerKind: input.providerKind,
        sourceLocale: input.sourceLocale,
        targetLocales: input.targetLocales,
        sourceText: unit.sourceText,
        glossaryMatchResolution: input.glossaryMatchResolution,
        actorUserId: input.actorUserId,
      });

      if (matches.length === 0) {
        continue;
      }

      usage.push({
        externalStringId: unit.externalStringId,
        key: unit.key,
        matches: matches.flatMap((match) => {
          const usage = toAgentRunGlossaryMatchUsage(match);
          return usage ? [usage] : [];
        }),
      });
    }

    return usage;
  }
}

export class TranslationMemoryConcordanceService {
  private readonly pipeline = new TranslationMemoryConcordancePipeline();

  searchForContext(input: MemoryConcordanceQuery) {
    return this.pipeline.search(input);
  }

  async collectUsageForUnits(input: {
    projectId: string;
    organizationId: string;
    providerKind?: ExternalTmsProviderKind;
    sourceLocale: string;
    targetLocales: string[];
    units: Array<{ externalStringId: string; key: string; sourceText: string }>;
    maxUnits?: number;
    translationMemoryMatchResolution?: TranslationMemoryMatchResolution;
  }) {
    const sample = input.units
      .filter((unit) => unit.sourceText.trim().length > 0)
      .slice(0, input.maxUnits ?? 5);

    const usage: Array<{
      externalStringId: string;
      key: string;
      matches: AgentRunTranslationMemoryMatchUsage[];
    }> = [];

    for (const unit of sample) {
      const matches = await this.searchForContext({
        projectId: input.projectId,
        organizationId: input.organizationId,
        providerKind: input.providerKind,
        sourceLocale: input.sourceLocale,
        targetLocales: input.targetLocales,
        sourceText: unit.sourceText,
        translationMemoryMatchResolution: input.translationMemoryMatchResolution,
      });

      if (matches.length === 0) {
        continue;
      }

      usage.push({
        externalStringId: unit.externalStringId,
        key: unit.key,
        matches: matches.map(toAgentRunTranslationMemoryMatchUsage),
      });
    }

    return usage;
  }
}

export async function loadGlossaryMatchesForContext(input: GlossaryConcordanceQuery) {
  return new GlossaryConcordanceService().searchForContext(input);
}

export async function loadTranslationMemoryMatchesForContext(input: MemoryConcordanceQuery) {
  return new TranslationMemoryConcordanceService().searchForContext(input);
}

export async function collectGlossaryUsageForUnits(
  input: Parameters<GlossaryConcordanceService["collectUsageForUnits"]>[0],
) {
  return new GlossaryConcordanceService().collectUsageForUnits(input);
}

export async function collectTranslationMemoryUsageForUnits(
  input: Parameters<TranslationMemoryConcordanceService["collectUsageForUnits"]>[0],
) {
  return new TranslationMemoryConcordanceService().collectUsageForUnits(input);
}
