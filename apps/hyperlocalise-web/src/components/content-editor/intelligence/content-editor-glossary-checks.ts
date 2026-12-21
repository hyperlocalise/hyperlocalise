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
import type { ContentEditorFormatMessageIntl } from "@/components/content-editor/message-format/content-editor-message-format-i18n";
import { contentEditorGlossaryChecksMessages } from "@/components/content-editor/shared/content-editor.messages";
import type {
  ContentEditorFormatCheck,
  ContentEditorGlossaryConcept,
  ContentEditorGlossaryTerm,
} from "@/components/content-editor/shared/types";

const UNICODE_WORD_CHAR = String.raw`\p{L}\p{N}_`;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function glossaryTermPattern(term: string, flags: string) {
  const normalizedTerm = term.trim();
  if (!normalizedTerm) {
    return null;
  }

  return new RegExp(
    `(?<![${UNICODE_WORD_CHAR}])${escapeRegExp(normalizedTerm)}(?![${UNICODE_WORD_CHAR}])`,
    flags,
  );
}

export function glossaryTermRanges(text: string, term: string) {
  const pattern = glossaryTermPattern(term, "giu");
  if (!pattern) {
    return [];
  }

  return Array.from(text.matchAll(pattern), (match) => {
    const start = match.index ?? 0;
    return { start, end: start + match[0].length };
  });
}

export function containsGlossaryTerm(text: string, term: string) {
  const pattern = glossaryTermPattern(term, "iu");
  return pattern ? pattern.test(text) : false;
}

export function glossaryFormatChecksForSegment(
  sourceText: string,
  targetText: string,
  glossaryTerms: ContentEditorGlossaryTerm[],
  intl: ContentEditorFormatMessageIntl,
): ContentEditorFormatCheck[] {
  if (glossaryTerms.length === 0 || !targetText.trim()) {
    return [];
  }

  const checks: ContentEditorFormatCheck[] = [];
  let evaluatedTermCount = 0;

  for (const term of glossaryTerms) {
    if (term.forbidden) {
      // A banned term from outside the string's glossary matches is flagged where it is used,
      // but does not make the string one that has glossary terms to comply with.
      if (!term.outsideSource) {
        evaluatedTermCount += 1;
      }
      const forbiddenTerm = term.target.trim() || term.source;
      if (containsGlossaryTerm(targetText, forbiddenTerm)) {
        checks.push({
          id: `glossary-forbidden-${term.id}`,
          label: intl.formatMessage(contentEditorGlossaryChecksMessages.forbiddenTermLabel),
          status: "fail",
          message: intl.formatMessage(contentEditorGlossaryChecksMessages.forbiddenTermMessage, {
            term: forbiddenTerm,
          }),
          category: "glossary",
          relatedTokens: [forbiddenTerm],
        });
      }
      continue;
    }

    if (!term.approved) {
      continue;
    }

    if (!containsGlossaryTerm(sourceText, term.source)) {
      continue;
    }

    const expectedTarget = term.target.trim();
    if (!expectedTarget) {
      continue;
    }

    evaluatedTermCount += 1;

    if (!containsGlossaryTerm(targetText, expectedTarget)) {
      checks.push({
        id: `glossary-missing-${term.id}`,
        label: intl.formatMessage(contentEditorGlossaryChecksMessages.missingTermLabel),
        status: "warn",
        message: intl.formatMessage(contentEditorGlossaryChecksMessages.missingTermMessage, {
          sourceTerm: term.source,
          targetTerm: expectedTarget,
        }),
        category: "glossary",
        relatedTokens: [term.source, expectedTarget],
      });
    }
  }

  if (evaluatedTermCount > 0 && checks.length === 0) {
    checks.push({
      id: "glossary-compliance",
      label: intl.formatMessage(contentEditorGlossaryChecksMessages.complianceLabel),
      status: "pass",
      message: intl.formatMessage(contentEditorGlossaryChecksMessages.compliancePassMessage),
      category: "glossary",
    });
  }

  return checks;
}

/**
 * The source-language glossary terms to mark in a string's source: each matched concept's source
 * terms, and the source of each glossary term matched without a concept. Banned terms from
 * outside the string are left out. Longer terms come first, so a phrase wins over a word in it.
 */
export function glossarySourceTermsToHighlight(input: {
  glossaryTerms?: readonly ContentEditorGlossaryTerm[];
  glossaryConcepts?: readonly ContentEditorGlossaryConcept[];
}): string[] {
  const terms = new Map<string, string>();
  const add = (term: string) => {
    const trimmed = term.trim();
    if (trimmed && !terms.has(trimmed.toLocaleLowerCase())) {
      terms.set(trimmed.toLocaleLowerCase(), trimmed);
    }
  };
  for (const concept of input.glossaryConcepts ?? []) {
    for (const term of concept.sourceTerms) {
      add(term.text);
    }
  }
  for (const term of input.glossaryTerms ?? []) {
    if (!term.outsideSource) {
      add(term.source);
    }
  }
  return [...terms.values()].toSorted((left, right) => right.length - left.length);
}
