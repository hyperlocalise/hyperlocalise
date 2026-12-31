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
import type { EditableGlossaryConcept, EditableGlossaryTerm } from "./glossary-term-changes";

export function editableGlossaryTerm(
  term: Partial<EditableGlossaryTerm> & { id: string; locale: string; term: string },
): EditableGlossaryTerm {
  return {
    isPrimary: false,
    status: "preferred",
    forbidden: false,
    gender: null,
    termType: null,
    partOfSpeech: "",
    note: "",
    ...term,
  };
}

/** The saved concept behind `matchedGlossaryConceptFixture`. */
export const editableResellerConcept: EditableGlossaryConcept = {
  primaryTerm: "Reseller",
  terms: [
    editableGlossaryTerm({
      id: "reseller-en",
      locale: "en-US",
      term: "Reseller",
      isPrimary: true,
      partOfSpeech: "noun",
    }),
    editableGlossaryTerm({
      id: "reseller-vi-preferred",
      locale: "vi-VN",
      term: "Đại lý",
      partOfSpeech: "noun",
      note: "Lower case in the middle of a sentence.",
    }),
    editableGlossaryTerm({
      id: "reseller-vi-alternate",
      locale: "vi-VN",
      term: "Nhà bán lại",
      status: "not_recommended",
      forbidden: true,
    }),
  ],
};
