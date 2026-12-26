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
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import type { Glossary as GlossaryRecord } from "@/lib/database/types";
import { createLogger } from "@/lib/log";
import { searchAttachedCrowdinGlossaryConcordance } from "@/lib/glossary/crowdin-glossary";
import { createGlossary } from "@/lib/glossary/glossary-provider";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  buildGlossaryTsQuery,
  type GlossaryConcordanceContext,
  type GlossaryConcordanceQuery,
} from "@/lib/glossary/glossary";
import { filterByGlossaryLocale, glossaryLocaleLanguage } from "@/lib/glossary/glossary-term-match";
import {
  hasGlossaryExpectedTarget,
  mergeGlossaryMatches,
  type NormalizedGlossaryMatch,
} from "@/lib/providers/contracts/glossary-match";

const glossaryLogger = createLogger("glossary-concordance");
const NATIVE_GLOSSARY_CONCORDANCE_CONCURRENCY = 5;
const CROWDIN_GLOSSARY_CONCORDANCE_BATCH_CONCURRENCY = 5;

export { buildGlossaryTsQuery };

type AttachedGlossaryRecord = GlossaryRecord;

/** A glossary to search. Lower priority numbers win; glossaries named by ID have none. */
type SearchedGlossary = { glossary: AttachedGlossaryRecord; priority?: number };

export type GlossaryConcordanceSearchInput = GlossaryConcordanceQuery & {
  projectId?: string;
  organizationId?: string;
  actorUserId?: string | null;
  glossaryIds?: string[];
};

/** Native projects use only native glossaries; external projects may use native or Crowdin glossaries. */
export function shouldIncludeAttachedGlossary(
  projectSource: (typeof schema.projectSourceEnum.enumValues)[number],
  glossary: AttachedGlossaryRecord,
): boolean {
  if (projectSource === "native") {
    return glossary.source === "native";
  }

  if (glossary.source === "native") {
    return true;
  }

  return glossary.source === "external_tms" && glossary.externalProviderKind === "crowdin";
}

function isNativeAttachedGlossary(glossary: AttachedGlossaryRecord): boolean {
  return glossary.source === "native";
}

function isCrowdinAttachedGlossary(glossary: AttachedGlossaryRecord): boolean {
  return glossary.source === "external_tms" && glossary.externalProviderKind === "crowdin";
}

function crowdinConcordanceBatchKey(glossary: AttachedGlossaryRecord): string {
  return `${glossary.externalProviderCredentialId ?? ""}:${glossary.externalProjectId ?? ""}`;
}

function partitionCrowdinGlossaries(
  glossaries: AttachedGlossaryRecord[],
): AttachedGlossaryRecord[][] {
  const groups = new Map<string, AttachedGlossaryRecord[]>();
  for (const glossary of glossaries) {
    const key = crowdinConcordanceBatchKey(glossary);
    const group = groups.get(key);
    if (group) {
      group.push(glossary);
      continue;
    }
    groups.set(key, [glossary]);
  }
  return [...groups.values()];
}

function supportsConcordanceSearch(glossary: AttachedGlossaryRecord): boolean {
  if (glossary.source === "native") {
    return true;
  }

  if (glossary.source !== "external_tms" || glossary.externalProviderKind !== "crowdin") {
    return false;
  }

  const termCapabilities = glossary.termCapabilities as Record<string, unknown>;
  if (termCapabilities.referenceOnly === true || termCapabilities.search === false) {
    return false;
  }

  return true;
}

function createConcordanceProviderContext(input: {
  organizationId: string;
  actorUserId?: string | null;
  glossary: GlossaryRecord;
}): Parameters<typeof createGlossary>[0] {
  const auth = {
    user: {
      workosUserId: "",
      localUserId: input.actorUserId ?? "",
      email: "",
    },
    organizations: [],
    organization: {
      workosOrganizationId: "",
      localOrganizationId: input.organizationId,
      name: "",
      membership: {
        role: "admin" as const,
        accessSource: "workos_authoritative" as const,
      },
    },
    activeOrganization: {
      workosOrganizationId: "",
      localOrganizationId: input.organizationId,
      name: "",
      membership: {
        role: "admin" as const,
        accessSource: "workos_authoritative" as const,
      },
    },
    membership: {
      role: "admin" as const,
      accessSource: "workos_authoritative" as const,
    },
    activeTeam: null,
    capabilities: [],
  } satisfies ApiAuthContext;

  return {
    auth,
    glossary: input.glossary,
    actorUserId: input.actorUserId,
  };
}

async function loadGlossariesForSearch(
  input: GlossaryConcordanceSearchInput,
): Promise<SearchedGlossary[]> {
  if (input.glossaryIds && input.glossaryIds.length > 0) {
    const glossaries = await db
      .select()
      .from(schema.glossaries)
      .where(
        and(
          inArray(schema.glossaries.id, input.glossaryIds),
          eq(schema.glossaries.status, "active"),
          eq(schema.glossaries.source, "native"),
        ),
      );
    return glossaries.map((glossary) => ({ glossary }));
  }

  if (!input.projectId) {
    return [];
  }

  return loadAttachedGlossaries(input.projectId);
}

async function resolveOrganizationId(
  input: GlossaryConcordanceSearchInput,
): Promise<string | undefined> {
  if (input.organizationId) {
    return input.organizationId;
  }

  if (!input.projectId) {
    return undefined;
  }

  const [project] = await db
    .select({ organizationId: schema.projects.organizationId })
    .from(schema.projects)
    .where(eq(schema.projects.id, input.projectId))
    .limit(1);

  return project?.organizationId;
}

/** The project's active glossaries, the highest priority first. */
async function loadAttachedGlossaries(projectId: string): Promise<SearchedGlossary[]> {
  const rows = await db
    .select({
      glossary: schema.glossaries,
      priority: schema.projectGlossaries.priority,
      projectSource: schema.projects.source,
    })
    .from(schema.projectGlossaries)
    .innerJoin(schema.glossaries, eq(schema.projectGlossaries.glossaryId, schema.glossaries.id))
    .innerJoin(schema.projects, eq(schema.projectGlossaries.projectId, schema.projects.id))
    .where(
      and(
        eq(schema.projectGlossaries.projectId, projectId),
        eq(schema.glossaries.status, "active"),
        or(eq(schema.projects.source, "external_tms"), eq(schema.glossaries.source, "native")),
      ),
    );

  return rows
    .filter((row) => shouldIncludeAttachedGlossary(row.projectSource, row.glossary))
    .map(({ glossary, priority }) => ({ glossary, priority }))
    .toSorted((left, right) => left.priority - right.priority);
}

/**
 * Lets the higher of two native glossaries win for a source term both match in the text. A term
 * the higher one has no translation for hides nothing, and glossaries with the same priority all
 * count. Keep in step with searchConcordanceGlossary in apps/go-svc and with
 * dropOverriddenGlossaryPairs, which does the same for terms not yet matched to a text.
 */
function dropOverriddenMatches(
  matches: NormalizedGlossaryMatch[],
  priorityByGlossaryId: ReadonlyMap<string, number>,
): NormalizedGlossaryMatch[] {
  const termKey = (match: NormalizedGlossaryMatch) =>
    `${match.sourceTerm.toLowerCase()}\u0000${match.targetLocale}`;
  const translatedAt = new Map<string, number>();
  for (const match of matches) {
    const priority = priorityByGlossaryId.get(match.glossaryId);
    if (priority === undefined || !hasGlossaryExpectedTarget(match)) continue;
    const key = termKey(match);
    translatedAt.set(key, Math.min(priority, translatedAt.get(key) ?? priority));
  }
  return matches.filter((match) => {
    const priority = priorityByGlossaryId.get(match.glossaryId);
    const highest = translatedAt.get(termKey(match));
    return priority === undefined || highest === undefined || priority <= highest;
  });
}

export async function searchGlossaryConcordance(
  input: GlossaryConcordanceSearchInput,
): Promise<NormalizedGlossaryMatch[]> {
  const tsQuery = buildGlossaryTsQuery(input.sourceText);
  if (!tsQuery) {
    return [];
  }

  const limit = input.limit ?? 20;
  const organizationId = await resolveOrganizationId(input);
  if (!organizationId) {
    return [];
  }

  const attached = await loadGlossariesForSearch(input);
  const searched = attached.filter(({ glossary }) => supportsConcordanceSearch(glossary));
  const searchable = searched.map(({ glossary }) => glossary);
  if (searchable.length === 0) {
    return [];
  }

  const concordanceCtx: GlossaryConcordanceContext = {
    organizationId,
    projectId: input.projectId ?? "",
    actorUserId: input.actorUserId,
  };

  const query: GlossaryConcordanceQuery = {
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    sourceText: input.sourceText,
    limit,
  };

  const nativeGlossaries = searchable.filter(isNativeAttachedGlossary);
  const crowdinGlossaries = searchable.filter(isCrowdinAttachedGlossary);
  const crowdinGroups = partitionCrowdinGlossaries(crowdinGlossaries);

  const [nativeMatchGroups, crowdinMatchGroups] = await Promise.all([
    mapWithConcurrency(
      nativeGlossaries,
      NATIVE_GLOSSARY_CONCORDANCE_CONCURRENCY,
      async (glossary) => {
        try {
          const adapter = createGlossary(
            createConcordanceProviderContext({
              organizationId,
              actorUserId: input.actorUserId,
              glossary,
            }),
          );
          return await adapter.searchConcordance(query, concordanceCtx);
        } catch (error) {
          glossaryLogger.error(
            { err: error, glossaryId: glossary.id, projectId: input.projectId ?? null },
            "Glossary concordance search failed for attached glossary",
          );
          return [];
        }
      },
    ),
    mapWithConcurrency(
      crowdinGroups,
      CROWDIN_GLOSSARY_CONCORDANCE_BATCH_CONCURRENCY,
      async (group) => {
        const representative = group[0];
        if (!representative) {
          return [];
        }

        try {
          return await searchAttachedCrowdinGlossaryConcordance({
            providerContext: createConcordanceProviderContext({
              organizationId,
              actorUserId: input.actorUserId,
              glossary: representative,
            }),
            attachedGlossaries: group,
            query,
          });
        } catch (error) {
          glossaryLogger.error(
            {
              err: error,
              glossaryIds: group.map((glossary) => glossary.id),
              projectId: input.projectId ?? null,
            },
            "Crowdin glossary concordance search failed for attached glossaries",
          );
          return [];
        }
      },
    ),
  ]);

  const nativePriorities = new Map(
    searched.flatMap(({ glossary, priority }) =>
      priority !== undefined && isNativeAttachedGlossary(glossary)
        ? [[glossary.id, priority] as const]
        : [],
    ),
  );
  const nativeMatches = dropOverriddenMatches(nativeMatchGroups.flat(), nativePriorities);
  return mergeGlossaryMatches([...nativeMatches, ...crowdinMatchGroups.flat()], limit);
}

/** At most this many banned terms reach one string's checks. */
const FORBIDDEN_TARGET_TERM_LIMIT = 200;

/** A target-language term a project's glossary bans wherever it appears. */
export type GlossaryForbiddenTargetTerm = {
  id: string;
  conceptId: string;
  glossaryId: string;
  term: string;
};

/**
 * The approved terms the project's native glossaries ban in a target language: not recommended,
 * obsolete, deprecated or forbidden. A translation may use one where the string's source has
 * none of its concept's terms, which the concordance lookup cannot see, so the checks get them
 * all.
 */
export async function loadForbiddenGlossaryTargetTerms(input: {
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  limit?: number;
}): Promise<GlossaryForbiddenTargetTerm[]> {
  try {
    return await queryForbiddenGlossaryTargetTerms(input);
  } catch (error) {
    // The string's own glossary matches still reach the checks.
    glossaryLogger.error(
      { err: error, projectId: input.projectId },
      "Forbidden glossary term lookup failed",
    );
    return [];
  }
}

async function queryForbiddenGlossaryTargetTerms(input: {
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  limit?: number;
}): Promise<GlossaryForbiddenTargetTerm[]> {
  const glossaryIds = (await loadAttachedGlossaries(input.projectId))
    .filter(
      ({ glossary }) =>
        isNativeAttachedGlossary(glossary) && glossary.sourceLocale === input.sourceLocale,
    )
    .map(({ glossary }) => glossary.id);
  if (glossaryIds.length === 0) {
    return [];
  }
  // Only the target locale and its language, so terms in other languages never fill the limit.
  const locales = [
    ...new Set([
      input.targetLocale.trim().replaceAll("_", "-").toLowerCase(),
      glossaryLocaleLanguage(input.targetLocale),
    ]),
  ].filter(Boolean);
  if (locales.length === 0) {
    return [];
  }

  const rows = await db
    .select({
      id: schema.glossaryTerms.id,
      conceptId: schema.glossaryTerms.conceptId,
      glossaryId: schema.glossaryTerms.glossaryId,
      locale: schema.glossaryTerms.locale,
      term: schema.glossaryTerms.term,
    })
    .from(schema.glossaryTerms)
    .where(
      and(
        inArray(schema.glossaryTerms.glossaryId, glossaryIds),
        isNotNull(schema.glossaryTerms.conceptId),
        isNotNull(schema.glossaryTerms.term),
        isNull(schema.glossaryTerms.archivedAt),
        eq(schema.glossaryTerms.reviewStatus, "approved"),
        // As `isBannedGlossaryTerm`: marked forbidden, or a not recommended status in any spelling.
        or(
          eq(schema.glossaryTerms.forbidden, true),
          sql`lower(replace(trim(${schema.glossaryTerms.status}), '_', ' ')) in ('not recommended', 'obsolete', 'deprecated', 'forbidden')`,
        ),
        inArray(sql`lower(replace(trim(${schema.glossaryTerms.locale}), '_', '-'))`, locales),
      ),
    )
    .orderBy(schema.glossaryTerms.conceptId, schema.glossaryTerms.id)
    .limit((input.limit ?? FORBIDDEN_TARGET_TERM_LIMIT) * 2);

  return pickForbiddenTargetTerms(rows, input.targetLocale, input.limit);
}

/**
 * The banned terms to check for a locale, chosen per concept: a concept's regional terms when it
 * has any (`fr-FR`), else its language terms (`fr`). One concept's regional terms never hide
 * another concept's language terms.
 */
export function pickForbiddenTargetTerms(
  rows: readonly {
    id: string;
    conceptId: string | null;
    glossaryId: string;
    locale: string | null;
    term: string | null;
  }[],
  targetLocale: string,
  limit = FORBIDDEN_TARGET_TERM_LIMIT,
): GlossaryForbiddenTargetTerm[] {
  const byConcept = new Map<string, (typeof rows)[number][]>();
  for (const row of rows) {
    if (!row.conceptId) continue;
    const concept = byConcept.get(row.conceptId) ?? [];
    concept.push(row);
    byConcept.set(row.conceptId, concept);
  }
  return [...byConcept.values()]
    .flatMap((concept) => filterByGlossaryLocale(concept, targetLocale, (row) => row.locale))
    .map((row) => ({
      id: row.id,
      conceptId: row.conceptId!,
      glossaryId: row.glossaryId,
      term: (row.term ?? "").trim(),
    }))
    .filter((row) => row.term.length > 0)
    .slice(0, limit);
}
