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
  concordanceSourceContainsTerm,
  filterByGlossaryLocale,
  textContainsGlossaryTerm,
  type GlossarySourceTerm,
} from "./glossary-term-match";

export type GlossaryTermConstraint = {
  sourceTerm: string;
  targetTerm: string;
  targetLocale: string;
  forbidden: boolean | null;
  caseSensitive?: boolean | null;
  /** True when word forms are off: only the term as written matches the source text. */
  exactFormOnly?: boolean | null;
  /**
   * Other target terms that also satisfy a preferred term, such as admitted terms of the same
   * concept. Using one of them is not a `missing_preferred_term`.
   */
  acceptedTargetTerms?: readonly string[] | null;
  /** Higher-priority terms: the rule does not apply to source text that holds one of them. */
  overriddenBy?: readonly GlossarySourceTerm[];
};

export type GlossaryValidationFailure = {
  sourceTerm: string;
  targetTerm: string;
  forbidden: boolean;
  reason: "missing_preferred_term" | "contains_forbidden_term";
};

export type GlossaryTranslationUnit = {
  externalStringId: string;
  key: string;
  sourceText: string;
  locale: string;
  translatedText: string;
};

/**
 * Whether a glossary rule applies to the source text: the text holds the term, on token boundaries
 * ("art" is not in "start"), and none of the higher-priority terms that override it.
 */
export function sourceContainsTerm(
  sourceText: string,
  term: GlossarySourceTerm & { overriddenBy?: readonly GlossarySourceTerm[] },
) {
  return (
    concordanceSourceContainsTerm(sourceText, term) &&
    !sourceContainsOverridingTerm(sourceText, term.overriddenBy)
  );
}

/** Whether the source text holds one of the higher-priority terms that override a rule. */
export function sourceContainsOverridingTerm(
  sourceText: string,
  overriddenBy: readonly GlossarySourceTerm[] | undefined,
) {
  return (overriddenBy ?? []).some((higher) => concordanceSourceContainsTerm(sourceText, higher));
}

/** One retry instruction for a glossary failure, shared by text and image jobs. */
export function glossaryFailureFeedback(failure: GlossaryValidationFailure) {
  return failure.forbidden
    ? `Do not use "${failure.targetTerm}" for "${failure.sourceTerm}".`
    : `Use "${failure.targetTerm}" for "${failure.sourceTerm}".`;
}

function translationContainsTerm(text: string, term: string, caseSensitive: boolean) {
  return textContainsGlossaryTerm(text, { term, caseSensitive });
}

export function validateGlossaryTermsInTranslation(input: {
  sourceText: string;
  translatedText: string;
  terms: GlossaryTermConstraint[];
}) {
  const failures: GlossaryValidationFailure[] = [];

  for (const term of input.terms) {
    const caseSensitive = term.caseSensitive === true;
    if (
      !sourceContainsTerm(input.sourceText, {
        sourceTerm: term.sourceTerm,
        caseSensitive,
        exactFormOnly: term.exactFormOnly === true,
        overriddenBy: term.overriddenBy,
      })
    ) {
      continue;
    }

    const hasTarget = translationContainsTerm(input.translatedText, term.targetTerm, caseSensitive);
    if (term.forbidden === true) {
      if (hasTarget) {
        failures.push({
          sourceTerm: term.sourceTerm,
          targetTerm: term.targetTerm,
          forbidden: true,
          reason: "contains_forbidden_term",
        });
      }
      continue;
    }

    const hasAcceptedTarget =
      hasTarget ||
      (term.acceptedTargetTerms ?? []).some((accepted) =>
        translationContainsTerm(input.translatedText, accepted, caseSensitive),
      );
    if (term.forbidden === false && !hasAcceptedTarget) {
      failures.push({
        sourceTerm: term.sourceTerm,
        targetTerm: term.targetTerm,
        forbidden: false,
        reason: "missing_preferred_term",
      });
    }
  }

  return failures;
}

function translationUnitKey(unit: Pick<GlossaryTranslationUnit, "externalStringId" | "locale">) {
  return `${unit.externalStringId}:${unit.locale}`;
}

/**
 * The terms for a target locale: those for exactly that locale, or, when there are none, those
 * for its language (`fr` terms for `fr-FR`).
 */
export function glossaryTermsForTargetLocale<T extends { targetLocale?: string | null }>(
  terms: readonly T[],
  locale: string,
): T[] {
  return filterByGlossaryLocale(terms, locale, (term) => term.targetLocale);
}

function glossaryTermsForLocale(terms: GlossaryTermConstraint[], locale: string) {
  return glossaryTermsForTargetLocale(terms, locale);
}

export function validateGlossaryForTranslationUnits(
  units: GlossaryTranslationUnit[],
  terms: GlossaryTermConstraint[],
) {
  const failuresByUnitKey = new Map<string, GlossaryValidationFailure[]>();

  for (const unit of units) {
    const localeTerms = glossaryTermsForLocale(terms, unit.locale);
    if (localeTerms.length === 0) {
      continue;
    }

    const failures = validateGlossaryTermsInTranslation({
      sourceText: unit.sourceText,
      translatedText: unit.translatedText,
      terms: localeTerms,
    });

    if (failures.length > 0) {
      failuresByUnitKey.set(translationUnitKey(unit), failures);
    }
  }

  return failuresByUnitKey;
}

export function translationUnitHasGlossaryViolations(
  unit: GlossaryTranslationUnit,
  terms: GlossaryTermConstraint[],
) {
  return validateGlossaryForTranslationUnits([unit], terms).size > 0;
}
