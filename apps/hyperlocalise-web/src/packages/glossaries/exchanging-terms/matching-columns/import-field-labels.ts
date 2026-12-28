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
import type { MessageDescriptor } from "react-intl";

import { glossaryImportMessages as messages } from "../glossary-import.messages";

/** The concept fields a column of a file with one column per language can hold. */
export const GLOSSARY_IMPORT_COLUMN_FIELDS = [
  "conceptId",
  "subject",
  "definition",
  "note",
  "partOfSpeech",
  "status",
  "translatable",
  "url",
  "figure",
] as const;

/** Labels of the fields go-svc names in a column mapping or a preview. */
const FIELD_MESSAGES: Record<string, MessageDescriptor> = {
  conceptId: messages.fieldConceptId,
  primaryTerm: messages.fieldPrimaryTerm,
  subject: messages.fieldSubject,
  definition: messages.fieldDefinition,
  note: messages.fieldNote,
  url: messages.fieldUrl,
  figure: messages.fieldFigure,
  translatable: messages.fieldTranslatable,
  partOfSpeech: messages.fieldPartOfSpeech,
  status: messages.fieldStatus,
  term: messages.fieldTerm,
  description: messages.fieldDescription,
  gender: messages.fieldGender,
  termType: messages.fieldTermType,
  lemma: messages.fieldLemma,
  caseSensitive: messages.fieldCaseSensitive,
  forbidden: messages.fieldForbidden,
  reviewStatus: messages.fieldReviewStatus,
};

export function glossaryImportFieldMessage(field: string): MessageDescriptor | undefined {
  return FIELD_MESSAGES[field];
}

const SKIP_REASON_MESSAGES: Record<string, MessageDescriptor> = {
  concept_exists: messages.skipConceptExists,
  concept_not_found: messages.skipConceptNotFound,
  row_has_no_terms: messages.skipNoTerms,
  missing_source_locale: messages.skipNoSourceTerm,
  invalid_locale: messages.skipInvalidLocale,
  picture_missing: messages.pictureMissing,
  picture_too_large: messages.pictureTooLarge,
  picture_unsupported: messages.pictureUnsupported,
};

/** The reason for a skip code, or undefined for one this app has no words for yet. */
export function glossaryImportSkipMessage(code: string): MessageDescriptor | undefined {
  return SKIP_REASON_MESSAGES[code];
}
