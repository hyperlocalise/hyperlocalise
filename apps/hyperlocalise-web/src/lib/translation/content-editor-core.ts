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
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import type {
  ContentEditorGlossaryConcept,
  ContentEditorGlossaryConceptTerm,
  ContentEditorGlossaryTerm,
  ContentEditorTranslationMemoryFragment,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";
import { inferTmMatchKind } from "@/packages/content-editor/reusing-translations/tm-match-quality";
import type { MemoryUnitContext } from "@/lib/translation/memory-entry-context";
import { crowdinTmsProvider } from "@/lib/providers/adapters/crowdin/crowdin-provider";
import { CrowdinApiClient } from "@/lib/providers/adapters/crowdin/crowdin-api";
import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import { lokaliseTmsProvider } from "@/lib/providers/adapters/lokalise/lokalise-provider";
import { LokaliseApiClient } from "@/lib/providers/adapters/lokalise/lokalise-api";
import { lokaliseAuth } from "@/lib/providers/adapters/lokalise/lokalise-auth";
import { PhraseApiClient } from "@/lib/providers/adapters/phrase/phrase-api";
import { phraseTmsProvider } from "@/lib/providers/adapters/phrase/phrase-provider";
import { SmartlingApiClient } from "@/lib/providers/adapters/smartling/smartling-api";
import { smartlingTmsProvider } from "@/lib/providers/adapters/smartling/smartling-provider";
import { tryLoadActiveTmsProviderContext } from "@/lib/providers/jobs/tms-provider-live";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import type {
  NormalizedGlossaryConceptTerm,
  NormalizedGlossaryMatch,
} from "@/lib/providers/contracts/glossary-match";
import { hasGlossaryExpectedTarget } from "@/lib/providers/contracts/glossary-match";
import {
  loadForbiddenGlossaryTargetTerms,
  type GlossaryForbiddenTargetTerm,
} from "@/lib/glossary/glossary-concordance";
import {
  glossaryPictureUrl,
  storedGlossaryPictureId,
} from "@/packages/glossaries/showing-pictures/glossary-picture";
import { filterByGlossaryLocale } from "@/lib/glossary/glossary-term-match";
import type { NormalizedTranslationMemoryMatch } from "@/lib/providers/contracts/translation-memory-match";
import { adaptMemoryTranslation } from "@/lib/translation/adapt-memory-translation";
import {
  loadMemoryMatchProvenance,
  type MemoryProvenanceViewer,
} from "@/lib/translation/memory-match-provenance";
import { findMemoryFragments } from "@/lib/translation/memory-fragments";
import { EXACT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";
import { catTranslationMemorySegmentAccess } from "@/lib/translation/content-editor-tm-segment";
import { searchLiveConcordance } from "@/lib/providers/capabilities/live-concordance";
import { defaultTranslationMemoryMatchResolution } from "@/lib/providers/capabilities/match-resolution";
import {
  buildGlossaryConceptDetailUrl,
  buildGlossaryDetailUrl,
} from "@/lib/glossary/glossary-detail-id";
import {
  glossaryTermFlagsFromStatus,
  isBannedGlossaryTerm,
} from "@/lib/providers/contracts/glossary-term-status";
import {
  GlossaryConcordanceService,
  TranslationMemoryConcordanceService,
} from "@/lib/translation/concordance";
import { assembleStringTranslationContextSnapshot } from "@/lib/translation/context";
import type {
  ContentEditorAiRecommendationError,
  ContentEditorAiRecommendationInput,
  ContentEditorAiRecommendationResult,
} from "@/lib/translation/domain";
import {
  ContentEditorRecommendationEngine,
  loadContentEditorSuggestionModel,
} from "@/lib/translation/generation";
import { recommendWithMachineTranslation } from "@/lib/translation/machine-translation-content-editor-recommendation";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { extractAiSdkTokenUsage, trackAiCallTokenUsage } from "@/lib/billing/agent-runtime-usage";

export type {
  ContentEditorVisualContext,
  ContentEditorVisualContextMarker,
  ContentEditorVisualContextScreenshot,
} from "@/packages/strings/describing-strings/visual-context";

export { pixelRectToPercentMarkers } from "@/packages/strings/describing-strings/visual-context";

export type ContentEditorSegmentConcordance = {
  glossaryTerms: ContentEditorGlossaryTerm[];
  glossaryConcepts?: ContentEditorGlossaryConcept[];
  translationMemoryMatches: ContentEditorTranslationMemoryMatch[];
  /** Translations of parts of the string. Left out for the projects of a connected TMS. */
  translationMemoryFragments?: ContentEditorTranslationMemoryFragment[];
};

/**
 * The same matches for someone who may only look things up: no links into the glossaries, no notes
 * on single terms, which were written for people who can open the glossary, and no editing or
 * deleting of memory entries.
 */
export function toLookupOnlyConcordance(
  concordance: ContentEditorSegmentConcordance,
): ContentEditorSegmentConcordance {
  return {
    ...concordance,
    glossaryConcepts: concordance.glossaryConcepts?.map((concept) => ({
      ...concept,
      glossaryUrl: undefined,
      conceptUrl: undefined,
      conceptId: undefined,
      canEdit: undefined,
      sourceTerms: concept.sourceTerms.map(withoutNote),
      targetTerms: concept.targetTerms.map(withoutNote),
    })),
    translationMemoryMatches: concordance.translationMemoryMatches.map((match) => ({
      ...match,
      canEdit: false,
      canDelete: false,
      segmentRef: undefined,
    })),
  };
}

function withoutNote(term: ContentEditorGlossaryConceptTerm): ContentEditorGlossaryConceptTerm {
  return { ...term, note: undefined };
}

function toCatGlossaryTerm(match: NormalizedGlossaryMatch): ContentEditorGlossaryTerm {
  return {
    id: match.id,
    source: match.sourceTerm,
    target: match.targetTerm,
    approved: match.termStatus.preferred,
    forbidden: match.termStatus.forbidden,
  };
}

function toCatGlossaryConceptTerm(
  term: NormalizedGlossaryConceptTerm,
): ContentEditorGlossaryConceptTerm {
  if (term.status?.trim()) {
    const forbidden = isBannedGlossaryTerm(term);
    return {
      ...term,
      preferred: !forbidden && glossaryTermFlagsFromStatus(term.status).preferred,
      forbidden,
    };
  }

  return { ...term };
}

function resolveCatGlossaryNavigationUrls(
  match: NormalizedGlossaryMatch,
  organizationSlug?: string,
): { glossaryUrl?: string; conceptUrl?: string } {
  if (!organizationSlug) {
    return {};
  }

  const usesInAppGlossaryNavigation =
    match.providerKind === "crowdin" || match.providerKind === null;
  if (!usesInAppGlossaryNavigation) {
    return {
      glossaryUrl: match.concept?.glossaryUrl ?? undefined,
    };
  }

  const glossaryUrl = buildGlossaryDetailUrl({
    organizationSlug,
    glossaryId: match.glossaryId,
    providerKind: match.providerKind,
    externalResourceId: match.externalResourceId,
  });

  const conceptId = match.providerKind === "crowdin" ? match.externalConceptId : match.concept?.id;
  const conceptUrl =
    conceptId != null
      ? buildGlossaryConceptDetailUrl({
          organizationSlug,
          glossaryId: match.glossaryId,
          conceptId,
          providerKind: match.providerKind,
          externalResourceId: match.externalResourceId,
        })
      : undefined;

  return { glossaryUrl, conceptUrl };
}

function toCatGlossaryTermsForAi(matches: NormalizedGlossaryMatch[]): ContentEditorGlossaryTerm[] {
  return matches.filter(hasGlossaryExpectedTarget).map(toCatGlossaryTerm);
}

function sameGlossaryText(left: string, right: string) {
  return left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();
}

/**
 * The terms a matched concept bans in the target language besides the one its match carries,
 * such as an obsolete term kept beside the preferred one. The checks name each when it is used.
 */
function toCatForbiddenConceptTerms(
  matches: NormalizedGlossaryMatch[],
  targetLocale: string,
): ContentEditorGlossaryTerm[] {
  const terms = new Map<string, ContentEditorGlossaryTerm>();
  for (const match of matches) {
    const targetTerms = match.concept?.targetTerms ?? [];
    for (const term of filterByGlossaryLocale(targetTerms, targetLocale, (item) => item.locale)) {
      if (!term.forbidden || !term.text.trim() || terms.has(term.id)) {
        continue;
      }
      if (match.termStatus.forbidden && sameGlossaryText(match.targetTerm, term.text)) {
        continue;
      }
      terms.set(term.id, {
        id: `forbidden:${term.id}`,
        source: match.sourceTerm,
        target: term.text.trim(),
        approved: false,
        forbidden: true,
      });
    }
  }
  return [...terms.values()];
}

/**
 * Banned terms of the project's glossaries whose concept is not in this string's source. Terms
 * the string's own matches already carry are left out.
 */
function toCatOutsideSourceForbiddenTerms(
  forbidden: GlossaryForbiddenTargetTerm[],
  known: ContentEditorGlossaryTerm[],
): ContentEditorGlossaryTerm[] {
  const terms = new Map<string, ContentEditorGlossaryTerm>();
  for (const term of forbidden) {
    const key = term.term.toLocaleLowerCase();
    if (
      terms.has(key) ||
      known.some((existing) => existing.forbidden && sameGlossaryText(existing.target, term.term))
    ) {
      continue;
    }
    terms.set(key, {
      id: `forbidden:${term.id}`,
      source: "",
      target: term.term,
      approved: false,
      forbidden: true,
      outsideSource: true,
    });
  }
  return [...terms.values()];
}

function toCatSegmentGlossaryTerms(
  matches: NormalizedGlossaryMatch[],
  targetLocale: string,
  forbidden: GlossaryForbiddenTargetTerm[] = [],
): ContentEditorGlossaryTerm[] {
  const terms = [
    ...toCatGlossaryTermsForAi(matches),
    ...toCatForbiddenConceptTerms(matches, targetLocale),
  ];
  return [...terms, ...toCatOutsideSourceForbiddenTerms(forbidden, terms)];
}

/**
 * The icon beside a glossary's name. A glossary of a connected TMS gets the automatic one of the
 * id it has in the list of glossaries, so it looks the same in both places.
 */
function catGlossaryIcon(match: NormalizedGlossaryMatch): ProjectIcon {
  const livePrefix = `${match.providerKind}:glossary:`;
  const seed =
    match.providerKind && !match.glossaryId.startsWith(livePrefix)
      ? `${livePrefix}${match.externalResourceId ?? match.glossaryId}`
      : match.glossaryId;
  return resolveProjectIcon(match.glossaryIcon, seed);
}

function toCatGlossaryConcept(
  match: NormalizedGlossaryMatch,
  organizationSlug?: string,
): ContentEditorGlossaryConcept {
  const navigationUrls = resolveCatGlossaryNavigationUrls(match, organizationSlug);
  const concept = match.concept;
  if (concept) {
    const pictureId = match.providerKind === null ? storedGlossaryPictureId(concept.figure) : null;
    return {
      id: `${match.glossaryId}:${concept.id}`,
      glossaryId: match.glossaryId,
      glossaryName: match.glossaryName,
      glossaryIcon: catGlossaryIcon(match),
      glossaryUrl: navigationUrls.glossaryUrl,
      conceptUrl: navigationUrls.conceptUrl,
      ...(match.providerKind === null ? { conceptId: concept.id } : {}),
      primaryTerm: concept.primaryTerm || match.sourceTerm,
      subject: concept.subject,
      definition: concept.definition ?? match.description,
      note: concept.note,
      ...(pictureId && organizationSlug
        ? { pictureUrl: glossaryPictureUrl(organizationSlug, pictureId) }
        : {}),
      translatable: concept.translatable ?? true,
      sourceTerms: concept.sourceTerms.map(toCatGlossaryConceptTerm),
      targetTerms: concept.targetTerms.map(toCatGlossaryConceptTerm),
    };
  }

  return {
    id: `${match.glossaryId}:${match.sourceLocale}:${match.sourceTerm}`,
    glossaryId: match.glossaryId,
    glossaryName: match.glossaryName,
    glossaryIcon: catGlossaryIcon(match),
    glossaryUrl: navigationUrls.glossaryUrl,
    conceptUrl: navigationUrls.conceptUrl,
    primaryTerm: match.sourceTerm,
    definition: match.description,
    translatable: true,
    sourceTerms: [
      {
        id: `${match.id}:source`,
        locale: match.sourceLocale,
        text: match.sourceTerm,
        preferred: match.termStatus.preferred,
        forbidden: match.termStatus.forbidden,
      },
    ],
    targetTerms: match.targetTerm.trim()
      ? [
          {
            id: `${match.id}:target`,
            locale: match.targetLocale,
            text: match.targetTerm,
            preferred: match.termStatus.preferred,
            forbidden: match.termStatus.forbidden,
          },
        ]
      : [],
  };
}

function toCatGlossaryConcepts(
  matches: NormalizedGlossaryMatch[],
  organizationSlug?: string,
): ContentEditorGlossaryConcept[] {
  const concepts = new Map<string, ContentEditorGlossaryConcept>();
  for (const match of matches) {
    const next = toCatGlossaryConcept(match, organizationSlug);
    const existing = concepts.get(next.id);
    if (!existing) {
      concepts.set(next.id, next);
      continue;
    }

    existing.glossaryUrl ??= next.glossaryUrl;
    existing.conceptUrl ??= next.conceptUrl;
    const sourceIds = new Set(existing.sourceTerms.map((term) => term.id));
    const targetIds = new Set(existing.targetTerms.map((term) => term.id));
    existing.sourceTerms.push(...next.sourceTerms.filter((term) => !sourceIds.has(term.id)));
    existing.targetTerms.push(...next.targetTerms.filter((term) => !targetIds.has(term.id)));
  }
  return [...concepts.values()];
}

function toCatTranslationMemoryMatch(
  match: NormalizedTranslationMemoryMatch,
  querySourceText: string,
  targetLocale: string,
): ContentEditorTranslationMemoryMatch {
  const matchPercent = match.matchScore ?? 0;
  const adapted = adaptMemoryTranslation({
    source: querySourceText,
    entrySource: match.sourceText,
    entryTarget: match.targetText,
  });

  return {
    id: match.id,
    sourceText: match.sourceText,
    targetText: adapted ?? match.targetText,
    ...(adapted === null ? {} : { originalTargetText: match.targetText }),
    matchPercent,
    matchKind: inferTmMatchKind(matchPercent, querySourceText, match.sourceText),
    contextLabel: match.memoryName,
    ...(match.targetLocale === targetLocale ? {} : { matchLocale: match.targetLocale }),
    ...(match.needsReview ? { needsReview: true } : {}),
    ...(match.matchPenalty ? { matchPenalty: match.matchPenalty } : {}),
    ...catTranslationMemorySegmentAccess(match),
  };
}

const projectCredentialLoaders = {
  crowdin: crowdinAuth,
  lokalise: lokaliseAuth,
};

export class ContentEditorConcordanceService {
  private readonly glossaryService = new GlossaryConcordanceService();
  private readonly memoryService = new TranslationMemoryConcordanceService();

  async loadSegmentConcordance(input: {
    organizationId: string;
    organizationSlug?: string;
    projectId: string;
    providerKind?: ExternalTmsProviderKind | null;
    actorUserId?: string | null;
    sourceLocale: string;
    targetLocale: string;
    sourceText: string;
    /**
     * The string's key and context note. A memory unit translated in the same context is an
     * in-context (101%) match.
     */
    sourceContext?: MemoryUnitContext;
    /** Lets matches be borrowed from the fallback languages the person may read. */
    canReadFallbackLocale?: (locale: string) => boolean;
    /** Who looks at the matches. Without it they don't say where they come from. */
    provenanceViewer?: MemoryProvenanceViewer;
  }): Promise<ContentEditorSegmentConcordance> {
    if (input.providerKind === "crowdin" || input.providerKind === "lokalise") {
      const project = await projectCredentialLoaders[input.providerKind].loadProjectCredential({
        organizationId: input.organizationId,
        projectId: input.projectId,
      });
      if (project) {
        const live = await searchLiveConcordance({
          organizationId: input.organizationId,
          credential: project.credential,
          actorUserId: input.actorUserId,
          externalProjectId: project.externalProjectId,
          sourceLocale: input.sourceLocale,
          targetLocale: input.targetLocale,
          sourceText: input.sourceText,
        });
        if (isErr(live)) {
          throw live.error;
        }
        return {
          glossaryTerms: toCatSegmentGlossaryTerms(live.value.glossaryTerms, input.targetLocale),
          glossaryConcepts: toCatGlossaryConcepts(live.value.glossaryTerms, input.organizationSlug),
          translationMemoryMatches: live.value.translationMemoryMatches.map((match) =>
            toCatTranslationMemoryMatch(match, input.sourceText, input.targetLocale),
          ),
        };
      }
    }

    const [glossaryMatches, forbiddenTargetTerms, translationMemoryMatches] = await Promise.all([
      this.glossaryService.searchForContext({
        projectId: input.projectId,
        organizationId: input.organizationId,
        providerKind: input.providerKind ?? undefined,
        actorUserId: input.actorUserId,
        sourceLocale: input.sourceLocale,
        targetLocales: [input.targetLocale],
        sourceText: input.sourceText,
      }),
      loadForbiddenGlossaryTargetTerms({
        projectId: input.projectId,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
      }),
      this.memoryService.searchForContext({
        projectId: input.projectId,
        organizationId: input.organizationId,
        providerKind: input.providerKind ?? undefined,
        actorUserId: input.actorUserId,
        sourceLocale: input.sourceLocale,
        targetLocales: [input.targetLocale],
        sourceText: input.sourceText,
        sourceContext: input.sourceContext,
        translationMemoryMatchResolution: defaultTranslationMemoryMatchResolution,
        includePendingReview: true,
        canReadFallbackLocale: input.canReadFallbackLocale,
      }),
    ]);

    // A translation of the whole string leaves nothing to put together from parts.
    const hasExactMatch = translationMemoryMatches.some(
      (match) => (match.matchScore ?? 0) >= EXACT_MEMORY_MATCH_SCORE,
    );
    const [fragments, provenance] = await Promise.all([
      hasExactMatch ? [] : findMemoryFragments(input),
      input.provenanceViewer
        ? loadMemoryMatchProvenance({
            organizationId: input.organizationId,
            projectId: input.projectId,
            entryIds: translationMemoryMatches
              .filter((match) => match.matchSource === "synced_database")
              .map((match) => match.id),
            viewer: input.provenanceViewer,
          })
        : null,
    ]);

    return {
      glossaryTerms: toCatSegmentGlossaryTerms(
        glossaryMatches,
        input.targetLocale,
        forbiddenTargetTerms,
      ),
      glossaryConcepts: toCatGlossaryConcepts(glossaryMatches, input.organizationSlug),
      translationMemoryMatches: translationMemoryMatches.map((match) => {
        const from = provenance?.get(match.id);
        return {
          ...toCatTranslationMemoryMatch(match, input.sourceText, input.targetLocale),
          ...(from ? { provenance: from } : {}),
        };
      }),
      translationMemoryFragments: fragments.map(({ memoryName, needsReview, ...fragment }) => ({
        ...fragment,
        contextLabel: memoryName,
        ...(needsReview ? { needsReview } : {}),
      })),
    };
  }
}

export class ContentEditorVisualContextService {
  async loadSegmentVisualContext(input: {
    organizationId: string;
    providerKind: ExternalTmsProviderKind;
    externalProjectId: string;
    externalStringId: string;
    sourcePath?: string;
    actorUserId?: string | null;
  }) {
    const context = await tryLoadActiveTmsProviderContext(input.organizationId, {
      actorUserId: input.actorUserId,
    });

    if (!context || context.providerKind !== input.providerKind) {
      return { screenshots: [] };
    }

    switch (input.providerKind) {
      case "crowdin": {
        const client = new CrowdinApiClient({
          token: context.secretMaterial,
          baseUrl: context.credential.baseUrl ?? undefined,
        });

        return crowdinTmsProvider.loadCatVisualContext({
          client,
          externalProjectId: input.externalProjectId,
          externalStringId: input.externalStringId,
        });
      }
      case "lokalise": {
        const client = new LokaliseApiClient({
          token: context.secretMaterial,
          baseUrl: context.credential.baseUrl ?? undefined,
        });

        return lokaliseTmsProvider.loadCatVisualContext({
          client,
          externalProjectId: input.externalProjectId,
          externalStringId: input.externalStringId,
        });
      }
      case "phrase": {
        const client = new PhraseApiClient({
          token: context.secretMaterial,
          region: context.credential.region,
          baseUrl: context.credential.baseUrl ?? undefined,
        });

        return phraseTmsProvider.loadCatVisualContext({
          client,
          externalProjectId: input.externalProjectId,
          externalStringId: input.externalStringId,
        });
      }
      case "smartling": {
        const client = new SmartlingApiClient({
          credentials: context.secretMaterial,
          authBaseUrl: context.credential.baseUrl ?? undefined,
        });

        return smartlingTmsProvider.loadCatVisualContext({
          client,
          externalProjectId: input.externalProjectId,
          externalStringId: input.externalStringId,
        });
      }
      default:
        return { screenshots: [] };
    }
  }
}

const defaultConcordanceService = new ContentEditorConcordanceService();
const defaultVisualContextService = new ContentEditorVisualContextService();

export async function loadContentEditorSegmentConcordance(
  input: Parameters<ContentEditorConcordanceService["loadSegmentConcordance"]>[0],
) {
  return defaultConcordanceService.loadSegmentConcordance(input);
}

export async function loadContentEditorSegmentVisualContext(
  input: Parameters<ContentEditorVisualContextService["loadSegmentVisualContext"]>[0],
) {
  return defaultVisualContextService.loadSegmentVisualContext(input);
}

export async function generateContentEditorAiRecommendation(
  input: ContentEditorAiRecommendationInput,
  options?: {
    signal?: AbortSignal;
    usageSource?: string;
    deferBilling?: (task: () => Promise<unknown>) => void;
  },
): Promise<Result<ContentEditorAiRecommendationResult, ContentEditorAiRecommendationError>> {
  const modelResult = await loadContentEditorSuggestionModel(input.projectId, {
    acceptsMachineTranslation: input.acceptsMachineTranslation,
    targetLocale: input.targetLocale,
  });
  // Who pays decides the credit check. That is not always the workspace's translation preference:
  // a workspace on its own DeepL key still gets the managed model for what DeepL can't answer.
  const aiFeatures = await ensureAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: input.projectId,
    capability: "translation",
    ...(modelResult.ok
      ? {
          modelSource:
            modelResult.credentialSource === "byok" ? ("byok" as const) : ("managed" as const),
        }
      : {}),
  });
  if (!aiFeatures.ok) {
    return err(aiFeatures.error);
  }
  if (!modelResult.ok) {
    return err({ code: modelResult.code, message: modelResult.message });
  }
  if (modelResult.engine === "machine_translation") {
    return recommendWithMachineTranslation(input, modelResult);
  }

  const hasPreloadedConcordance =
    input.glossaryTerms !== undefined || input.translationMemoryMatches !== undefined;

  const contextResult = await assembleStringTranslationContextSnapshot(
    input.projectId,
    {
      sourceLocale: input.sourceLocale,
      targetLocales: [input.targetLocale],
      sourceText: input.sourceText,
      context: input.context ?? undefined,
      maxLength: input.maxLength,
      metadata: {
        sourcePath: input.sourcePath,
        key: input.key,
      },
    },
    undefined,
    {
      organizationId: input.organizationId,
      translationMemoryMatchResolution: defaultTranslationMemoryMatchResolution,
      skipConcordance: hasPreloadedConcordance,
    },
  );

  if (!contextResult.ok) {
    return err({
      code: "translation_context_assembly_failed",
      message: contextResult.message,
    });
  }

  const usages: unknown[] = [];
  try {
    const recommendation = await new ContentEditorRecommendationEngine(modelResult.model).recommend(
      input,
      {
        projectName: contextResult.snapshot.project.name,
        projectTranslationContext: contextResult.snapshot.project.translationContext,
        knowledgeMemory: contextResult.snapshot.knowledgeMemory ?? undefined,
        glossaryTerms: input.glossaryTerms ?? contextResult.snapshot.glossaryTerms ?? [],
        translationMemoryMatches:
          input.translationMemoryMatches ?? contextResult.snapshot.translationMemoryMatches ?? [],
      },
      {
        signal: options?.signal,
        modelId: modelResult.modelId,
        onUsage: (value) => {
          usages.push(value);
        },
      },
    );

    return ok(recommendation);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }

    return err({
      code: "ai_recommendation_failed",
      message:
        error instanceof Error ? error.message : "Failed to generate AI translation recommendation",
    });
  } finally {
    for (const usage of usages) {
      await trackAiCallTokenUsage(
        {
          organizationId: input.organizationId,
          source: options?.usageSource ?? "content_editor_ai_suggestion",
          lineItemId: input.rewrite ? "ai.agent.tokens" : "ai.translate.tokens",
          tokenUsage: extractAiSdkTokenUsage(usage),
          modelId: modelResult.modelId,
          credentialSource: modelResult.credentialSource,
          projectId: input.projectId,
        },
        { defer: options?.deferBilling },
      );
    }
  }
}
