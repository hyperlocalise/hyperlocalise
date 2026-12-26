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
import { describe, expect, it } from "vite-plus/test";

import {
  glossaryTermDeletion,
  glossaryTermDraft,
  glossaryTermPatch,
} from "./glossary-term-changes";
import { editableGlossaryTerm, editableResellerConcept } from "./glossary-term-changes.fixture";

const [source, target, banned] = editableResellerConcept.terms;
const partner = editableGlossaryTerm({
  id: "partner-en",
  locale: "en-US",
  term: "Partner",
  isPrimary: true,
  status: "admitted",
});
const withPartner = {
  ...editableResellerConcept,
  terms: [...editableResellerConcept.terms, partner],
};

describe("glossaryTermPatch", () => {
  it("is null while nothing changed, also after an import's own spelling", () => {
    const imported = { ...target, partOfSpeech: "Noun" };
    expect(
      glossaryTermPatch(editableResellerConcept, target, glossaryTermDraft(target)),
    ).toBeNull();
    expect(
      glossaryTermPatch(editableResellerConcept, imported, {
        ...glossaryTermDraft(imported),
        term: ` ${imported.term} `,
      }),
    ).toBeNull();
  });

  it("sends only what changed", () => {
    expect(
      glossaryTermPatch(editableResellerConcept, target, {
        ...glossaryTermDraft(target),
        note: "",
      }),
    ).toEqual({ terms: [{ id: target.id, note: "" }], preserveOmittedTerms: true });
  });

  it("lifts the ban of a term that people allow again", () => {
    const draft = glossaryTermDraft(banned);
    expect(draft.status).toBe("not_recommended");
    expect(
      glossaryTermPatch(editableResellerConcept, banned, { ...draft, status: "admitted" })?.terms,
    ).toEqual([{ id: banned.id, status: "admitted", forbidden: false }]);
    expect(
      glossaryTermPatch(editableResellerConcept, banned, { ...draft, status: "obsolete" })?.terms,
    ).toEqual([{ id: banned.id, status: "obsolete" }]);
  });

  it("renames the concept with the source term it is known by", () => {
    expect(
      glossaryTermPatch(withPartner, source, { ...glossaryTermDraft(source), term: "Dealer " }),
    ).toEqual({
      primaryTerm: "Dealer",
      terms: [{ id: source.id, term: "Dealer" }],
      preserveOmittedTerms: true,
    });
    expect(
      glossaryTermPatch(withPartner, partner, { ...glossaryTermDraft(partner), term: "Ally" }),
    ).not.toHaveProperty("primaryTerm");
  });
});

describe("glossaryTermDeletion", () => {
  it("deletes one term and keeps the others", () => {
    expect(glossaryTermDeletion(editableResellerConcept, target)).toEqual({
      deletedTermIds: [target.id],
      preserveOmittedTerms: true,
    });
  });

  it("names the concept after the source term that is left", () => {
    expect(glossaryTermDeletion(withPartner, source)).toMatchObject({ primaryTerm: "Partner" });
  });

  it("is null for the only source term, because the concept has no name without it", () => {
    expect(glossaryTermDeletion(editableResellerConcept, source)).toBeNull();
  });
});
