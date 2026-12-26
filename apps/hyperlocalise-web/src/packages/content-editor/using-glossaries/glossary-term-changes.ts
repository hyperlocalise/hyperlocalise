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
import { selectGlossaryPrimaryTerm } from "@/lib/glossary/glossary-primary-term";
import type { GlossaryTermMetadataDraft } from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";

import { normalizedCatGlossaryTermStatus } from "./glossary-term-status";

/** A saved term, with what the editor lets people change. */
export type EditableGlossaryTerm = {
  id: string;
  locale: string;
  term: string;
  /** Whether it is in the glossary's source language. */
  isPrimary: boolean;
  status: string;
  forbidden: boolean;
  gender: string | null;
  termType: string | null;
  partOfSpeech: string;
  note: string;
};

/** A saved concept. Its name is a copy of one of its source terms. */
export type EditableGlossaryConcept = {
  primaryTerm: string;
  terms: EditableGlossaryTerm[];
};

export type GlossaryTermDraft = GlossaryTermMetadataDraft & { term: string; note: string };

/** Only what changed, so that nothing somebody else saved in the meantime is put back. */
export type GlossaryConceptPatch = {
  primaryTerm?: string;
  terms?: (Partial<GlossaryTermDraft> & { id: string; forbidden?: false })[];
  deletedTermIds?: string[];
  /** Keeps the terms that the patch doesn't name. */
  preserveOmittedTerms: true;
};

export function glossaryTermDraft(term: EditableGlossaryTerm): GlossaryTermDraft {
  return {
    term: term.term,
    note: term.note,
    status: normalizedCatGlossaryTermStatus({ ...term, text: term.term }),
    gender: term.gender,
    termType: term.termType,
    // A term from an import can say "Noun".
    partOfSpeech: term.partOfSpeech.trim().toLowerCase(),
  };
}

function conceptName(terms: EditableGlossaryTerm[], sourceLocale: string) {
  return selectGlossaryPrimaryTerm(
    terms.map((term) => ({ ...term, text: term.term })),
    sourceLocale,
  )?.text;
}

/** The new name of the concept, when a change to its terms gives it another one. */
function renamedConcept(
  concept: EditableGlossaryConcept,
  changed: EditableGlossaryTerm,
  terms: EditableGlossaryTerm[],
) {
  if (!changed.isPrimary) return {};
  const primaryTerm = conceptName(terms, changed.locale);
  return primaryTerm && primaryTerm !== conceptName(concept.terms, changed.locale)
    ? { primaryTerm }
    : {};
}

/** What to save for one term, or null when nothing changed. */
export function glossaryTermPatch(
  concept: EditableGlossaryConcept,
  term: EditableGlossaryTerm,
  draft: GlossaryTermDraft,
): GlossaryConceptPatch | null {
  const saved = glossaryTermDraft(term);
  const next = { ...draft, term: draft.term.trim() };
  const changes = Object.fromEntries(
    Object.entries(next).filter(([field, value]) => value !== saved[field as keyof typeof saved]),
  ) as Partial<GlossaryTermDraft>;
  if (Object.keys(changes).length === 0) return null;

  const allowed =
    changes.status === "preferred" || changes.status === "admitted" || changes.status === "draft";
  return {
    ...renamedConcept(
      concept,
      term,
      concept.terms.map((other) => (other.id === term.id ? { ...other, ...changes } : other)),
    ),
    // The ban of an imported term is stored apart from its status, and would win over it.
    terms: [
      { id: term.id, ...changes, ...(allowed && term.forbidden ? { forbidden: false } : {}) },
    ],
    preserveOmittedTerms: true,
  };
}

/** What to save to delete one term, or null when the concept has no name without it. */
export function glossaryTermDeletion(
  concept: EditableGlossaryConcept,
  term: EditableGlossaryTerm,
): GlossaryConceptPatch | null {
  const rest = concept.terms.filter((other) => other.id !== term.id);
  if (term.isPrimary && !rest.some((other) => other.isPrimary)) return null;
  return {
    ...renamedConcept(concept, term, rest),
    deletedTermIds: [term.id],
    preserveOmittedTerms: true,
  };
}
