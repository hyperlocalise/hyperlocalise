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
