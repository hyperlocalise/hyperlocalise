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
import type { Glossary as NativeGlossaryRecord } from "@/lib/database/types";
import type { NormalizedGlossaryMatch } from "@/lib/providers/contracts/glossary-match";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import { isValidatedTrailingSVariant } from "./glossary-term-match";

export type GlossaryConcordanceQuery = {
  sourceLocale: string;
  targetLocales: string[];
  sourceText: string;
  limit?: number;
};

export type GlossaryConcordanceContext = {
  organizationId: string;
  projectId: string;
  actorUserId?: string | null;
};

const maxConcordanceSearchTerms = 50;

export { isValidatedTrailingSVariant };

export function buildGlossaryTsQuery(input: string): string | null {
  const words = input
    .replace(/[&|!():*<>'"-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxConcordanceSearchTerms);

  const tsQuery = words
    .flatMap((word) => [
      word,
      ...(word.toLocaleLowerCase().endsWith("s") &&
      isValidatedTrailingSVariant(word.slice(0, -1), word)
        ? [word.slice(0, -1)]
        : []),
    ])
    .map((word) => `${word}:*`)
    .join(" | ");

  return tsQuery.length > 0 ? tsQuery : null;
}

export type NativeGlossary = NativeGlossaryRecord;

export const glossaryPartOfSpeechValues = [
  "adjective",
  "adposition",
  "adverb",
  "auxiliary",
  "coordinating conjunction",
  "determiner",
  "interjection",
  "noun",
  "numeral",
  "particle",
  "pronoun",
  "proper noun",
  "subordinating conjunction",
  "verb",
  "other",
] as const;

export type GlossaryPartOfSpeech = (typeof glossaryPartOfSpeechValues)[number];

export const glossaryGenderValues = ["masculine", "feminine", "neuter", "other"] as const;
export type GlossaryGender = (typeof glossaryGenderValues)[number];

export const glossaryTermTypeValues = [
  "full form",
  "acronym",
  "abbreviation",
  "short form",
  "phrase",
  "variant",
] as const;
export type GlossaryTermType = (typeof glossaryTermTypeValues)[number];

export const glossaryTermStatusValues = [
  "preferred",
  "admitted",
  "draft",
  "not_recommended",
  "obsolete",
] as const;
export type GlossaryTermStatus = (typeof glossaryTermStatusValues)[number];

/**
 * How a term may be used in translations, as glossary screens show it. It folds
 * the stored status and the `forbidden` flag into the four states people pick:
 * `not_recommended` and `obsolete` are both shown as deprecated, and a forbidden
 * term is forbidden whatever its stored status.
 */
export const glossaryTermUsageStatusValues = [
  "preferred",
  "admitted",
  "deprecated",
  "forbidden",
] as const;
export type GlossaryTermUsageStatus = (typeof glossaryTermUsageStatusValues)[number];

export const deprecatedGlossaryTermStatuses = [
  "not_recommended",
  "obsolete",
] as const satisfies readonly GlossaryTermStatus[];

export function glossaryTermUsageStatus(term: {
  status: string;
  forbidden: boolean;
}): GlossaryTermUsageStatus | null {
  if (term.forbidden) return "forbidden";
  if (term.status === "preferred" || term.status === "admitted") return term.status;
  if ((deprecatedGlossaryTermStatuses as readonly string[]).includes(term.status))
    return "deprecated";
  return null;
}

/** The stored fields that give a term the usage status someone picked. */
export function glossaryTermFieldsForUsageStatus(status: GlossaryTermUsageStatus): {
  status: GlossaryTermStatus;
  forbidden: boolean;
} {
  if (status === "forbidden") return { status: "not_recommended", forbidden: true };
  if (status === "deprecated") return { status: "obsolete", forbidden: false };
  return { status, forbidden: false };
}

export type GlossaryProjectRecord = {
  projectId: string;
  projectName: string;
  priority: number;
  sourceLocale: string | null;
  targetLocales: string[];
  source: string;
  externalUrl: string | null;
};

export type GlossaryConceptImportEntry = {
  conceptKey: string;
  locale: string;
  term: string;
  subject?: string;
  definition?: string;
  translatable?: boolean;
  note?: string;
  url?: string;
  partOfSpeech?: string;
  gender?: string | null;
  termType?: string | null;
  status?: GlossaryTermStatus;
};

export type NativeGlossaryTermInput = {
  locale: string;
  text: string;
  description?: string;
  partOfSpeech?: string;
  status?: string;
  type?: string;
  gender?: string;
  note?: string;
  url?: string;
  lemma?: string;
  pronunciation?: string;
  forbidden?: boolean;
};

export type GlossaryConceptTerm = NativeGlossaryTermInput & {
  id?: number | string;
  conceptId?: number;
  userId?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type NativeGlossaryLanguageDetails = {
  locale: string;
  userId: number | null;
  definition: string;
  note: string;
  createdAt: string | null;
  updatedAt: string | null;
};

export type GlossaryConcept = {
  conceptId?: number;
  primaryTerm: string;
  sourceLocale: string;
  subject?: string;
  definition?: string;
  translatable?: boolean;
  note?: string;
  url?: string | null;
  figure?: string | null;
  externalKey?: string;
  externalUserId?: string | null;
  languageDetails?: NativeGlossaryLanguageDetails[];
  externalCreatedAt?: string | null;
  externalUpdatedAt?: string | null;
  terms: GlossaryConceptTerm[];
};

export type GlossaryPrimaryTermCandidate = {
  id?: number | string;
  locale: string;
  text: string;
  status?: string | null;
};

export function selectGlossaryPrimaryTerm<T extends GlossaryPrimaryTermCandidate>(
  terms: T[],
  sourceLocale: string,
): T | undefined {
  const sourceTerms = terms.filter((term) => term.locale === sourceLocale);
  return (
    sourceTerms.find(
      (term) => term.status?.trim().toLowerCase().replaceAll(" ", "_") === "preferred",
    ) ??
    [...sourceTerms].sort((left, right) => {
      const leftId = left.id == null ? Number.NaN : Number(left.id);
      const rightId = right.id == null ? Number.NaN : Number(right.id);
      if (Number.isFinite(leftId) && Number.isFinite(rightId)) return leftId - rightId;
      if (Number.isFinite(leftId)) return -1;
      if (Number.isFinite(rightId)) return 1;
      return String(left.id ?? "").localeCompare(String(right.id ?? ""));
    })[0]
  );
}

export type GlossaryConceptRequestTerm = {
  id?: number | string;
  locale: string;
  term: string;
  description?: string;
  note?: string;
  partOfSpeech?: string;
  status?: string;
  termType?: string | null;
  gender?: string | null;
  url?: string | null;
  lemma?: string | null;
  pronunciation?: string | null;
  forbidden?: boolean;
};

export type GlossaryConceptInput = {
  primaryTerm?: string;
  sourceLocale?: string;
  subject?: string;
  definition?: string;
  translatable?: boolean;
  note?: string;
  url?: string | null;
  figure?: string | null;
  terms?: Array<GlossaryConceptRequestTerm | GlossaryConceptTerm>;
  preserveOmittedTerms?: boolean;
  deletedTermIds?: string[];
};

export class GlossaryValidationError extends Error {
  constructor(
    readonly code:
      | "invalid_part_of_speech"
      | "stale_glossary_term_id"
      | "crowdin_validation_failed"
      | "glossary_target_locale_required"
      | "glossary_target_locale_ambiguous",
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "GlossaryValidationError";
  }
}

export function normalizeGlossaryPartOfSpeech(
  value: string | null | undefined,
  options: { required?: boolean } = {},
): GlossaryPartOfSpeech | undefined {
  const required = options.required ?? true;
  const normalized = value?.trim().toLowerCase() ?? "";
  if (!normalized) {
    if (!required) return undefined;
    throw new GlossaryValidationError(
      "invalid_part_of_speech",
      "Every glossary term must have a valid part of speech",
    );
  }

  const aliased = normalized === "preposition" ? "adposition" : normalized;
  if (!(glossaryPartOfSpeechValues as readonly string[]).includes(aliased)) {
    throw new GlossaryValidationError(
      "invalid_part_of_speech",
      "Every glossary term must have a valid part of speech",
    );
  }
  return aliased as GlossaryPartOfSpeech;
}

export function normalizeGlossaryGender(
  value: string | null | undefined,
): GlossaryGender | undefined {
  const normalized = value?.trim().toLowerCase() ?? "";
  return (glossaryGenderValues as readonly string[]).includes(normalized)
    ? (normalized as GlossaryGender)
    : undefined;
}

export function normalizeGlossaryTermType(
  value: string | null | undefined,
): GlossaryTermType | undefined {
  const normalized = value?.trim().toLowerCase() ?? "";
  return (glossaryTermTypeValues as readonly string[]).includes(normalized)
    ? (normalized as GlossaryTermType)
    : undefined;
}

export function normalizeGlossaryTermStatus(value: string | null | undefined): GlossaryTermStatus {
  const normalized = value?.trim().toLowerCase().replaceAll(" ", "_") ?? "";
  return (glossaryTermStatusValues as readonly string[]).includes(normalized)
    ? (normalized as GlossaryTermStatus)
    : "draft";
}

export abstract class Glossary {
  abstract readonly kind: "native" | "crowdin";
  abstract readonly id: string;
  abstract queryProjectCount(): Promise<number>;

  static async queryProjectCounts(glossaries: Glossary[]) {
    const projectCountsByGlossaryId = new Map<string, number>();

    for (const glossary of glossaries) {
      projectCountsByGlossaryId.set(glossary.id, 0);
    }

    const counts = await mapWithConcurrency(glossaries, 5, async (glossary) => ({
      glossaryId: glossary.id,
      projectCount: await glossary.queryProjectCount(),
    }));

    for (const count of counts) {
      projectCountsByGlossaryId.set(count.glossaryId, count.projectCount);
    }

    return projectCountsByGlossaryId;
  }

  abstract get(): Promise<NativeGlossary | null>;
  abstract listProjects(): Promise<GlossaryProjectRecord[]>;
  abstract update(payload: {
    name?: string;
    description?: string;
    sourceLocale?: string;
  }): Promise<NativeGlossary | null>;
  abstract delete(): Promise<boolean>;
  abstract listConcepts(): Promise<GlossaryConcept[]>;
  abstract getConcept(conceptId: string): Promise<GlossaryConcept | null>;
  abstract createConcept(input: GlossaryConceptInput): Promise<GlossaryConcept | null>;
  abstract updateConcept(
    conceptId: string,
    input: GlossaryConceptInput,
  ): Promise<GlossaryConcept | null>;
  abstract deleteConcept(conceptId: string): Promise<boolean>;
  abstract importConcepts(
    entries: GlossaryConceptImportEntry[],
  ): Promise<{ concepts: GlossaryConcept[]; skipped: number }>;
  abstract attachProject(projectId: string, priority: number): Promise<void>;
  abstract detachProject(projectId: string): Promise<void>;
  abstract createTerm(
    conceptId: string,
    term: NativeGlossaryTermInput,
  ): Promise<GlossaryConcept | GlossaryConceptTerm | null>;
  abstract updateTerm(
    conceptId: string,
    termId: string,
    term: NativeGlossaryTermInput,
  ): Promise<GlossaryConcept | GlossaryConceptTerm | null>;
  abstract deleteTerm(conceptId: string, termId: string): Promise<boolean>;
  abstract searchConcordance(
    query: GlossaryConcordanceQuery,
    ctx: GlossaryConcordanceContext,
  ): Promise<NormalizedGlossaryMatch[]>;
}
