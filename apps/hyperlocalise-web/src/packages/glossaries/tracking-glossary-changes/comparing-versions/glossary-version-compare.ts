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
import type { IntlShape } from "react-intl";

import type { GlossaryConceptVersion } from "../glossary-concept-version";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { glossaryFieldLabel, glossaryFieldValue, isGlossaryTextField } from "../glossary-changes";

const CONCEPT_FIELDS = [
  "primaryTerm",
  "subject",
  "definition",
  "translatable",
  "note",
  "url",
] as const;

const TERM_FIELDS = [
  "term",
  "locale",
  "status",
  "forbidden",
  "reviewStatus",
  "partOfSpeech",
  "gender",
  "termType",
  "description",
  "note",
  "url",
  "lemma",
  "pronunciation",
  "caseSensitive",
  "includeWordForms",
] as const;

export type GlossaryVersionRow = {
  key: string;
  label: string;
  /** Null when the concept or term did not exist in that version. */
  before: string | null;
  after: string | null;
  changed: boolean;
  /** Text people write, where a change is shown word by word. */
  isText: boolean;
};

/**
 * Two versions of a concept side by side. A deleted concept has no values. Every concept field and every term has a row; the
 * other fields of a term only have one when they differ.
 */
export function compareGlossaryVersions(
  before: GlossaryConceptVersion,
  after: GlossaryConceptVersion,
  intl: IntlShape,
): GlossaryVersionRow[] {
  const rows = CONCEPT_FIELDS.map((field) =>
    row(
      field,
      field,
      glossaryFieldLabel(field, intl),
      before.concept ? glossaryFieldValue(field, before.concept[field], intl) : null,
      after.concept ? glossaryFieldValue(field, after.concept[field], intl) : null,
    ),
  );
  // Few concepts have a picture, so it only has a row where one of the versions does.
  if (before.concept?.figure || after.concept?.figure) {
    rows.push(
      row(
        "figure",
        "figure",
        glossaryFieldLabel("figure", intl),
        before.concept ? glossaryFieldValue("figure", before.concept.figure, intl) : null,
        after.concept ? glossaryFieldValue("figure", after.concept.figure, intl) : null,
      ),
    );
  }
  const beforeTerms = new Map(before.terms.map((term) => [term.id, term]));
  const afterTerms = new Map(after.terms.map((term) => [term.id, term]));
  for (const id of new Set([...beforeTerms.keys(), ...afterTerms.keys()])) {
    const old = beforeTerms.get(id);
    const current = afterTerms.get(id);
    const languages = [old, current].flatMap((term) =>
      term ? [formatLocaleDisplayName(intl, term.locale)] : [],
    );
    // A term moved to another language is labelled with both.
    const language = [...new Set(languages)].join(" → ");
    for (const field of TERM_FIELDS) {
      const next = row(
        `${id}-${field}`,
        field,
        field === "term" ? language : `${language} · ${glossaryFieldLabel(field, intl)}`,
        old ? glossaryFieldValue(field, old[field], intl) : null,
        current ? glossaryFieldValue(field, current[field], intl) : null,
      );
      if (field === "term" || (old && current && next.changed)) rows.push(next);
    }
  }
  return rows;
}

function row(
  key: string,
  field: string,
  label: string,
  before: string | null,
  after: string | null,
): GlossaryVersionRow {
  return {
    key,
    label,
    before,
    after,
    changed: before !== after,
    isText: isGlossaryTextField(field),
  };
}
