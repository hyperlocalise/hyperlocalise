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
import type {
  GlossaryGender,
  GlossaryPartOfSpeech,
  GlossaryTermStatus,
  GlossaryTermType,
} from "@/lib/glossary/glossary-term-properties";

/** A saved term of the concept that people edit. */
export type EditedTerm = {
  id: string;
  locale: string;
  term: string;
  partOfSpeech: string;
  gender: string | null;
  termType: string | null;
  status: GlossaryTermStatus;
  description: string;
  note: string;
  url?: string | null;
  pronunciation?: string | null;
  caseSensitive: boolean;
  includeWordForms?: boolean;
  forbidden: boolean;
  createdAt: string;
  updatedAt: string;
};

/** The saved concept that people edit. */
export type EditedConcept = {
  id: string;
  primaryTerm: string;
  subject: string;
  definition: string;
  translatable: boolean;
  note: string;
  url: string | null;
  /** A stored picture (`file_…`), or an address on another site from an import. */
  figure?: string | null;
  terms?: EditedTerm[];
};

/** One term to save. Without an id it is new. */
export type ConceptTermChanges = {
  id?: string;
  locale: string;
  term: string;
  partOfSpeech?: GlossaryPartOfSpeech;
  gender?: GlossaryGender | null;
  termType?: GlossaryTermType | null;
  status: GlossaryTermStatus;
  description: string;
  note: string;
  url: string;
  pronunciation: string;
  caseSensitive?: boolean;
  includeWordForms?: boolean;
  forbidden: boolean;
};

export type NewConcept = {
  primaryTerm: string;
  subject: string;
  definition: string;
  translatable: boolean;
  note: string;
  url?: string;
  /** Null takes the picture away. */
  figure: string | null;
  terms: ConceptTermChanges[];
};

export type ConceptChanges = NewConcept & {
  /** Keeps the saved terms that are not in `terms`, except the deleted ones. */
  preserveOmittedTerms: true;
  deletedTermIds: string[];
};
