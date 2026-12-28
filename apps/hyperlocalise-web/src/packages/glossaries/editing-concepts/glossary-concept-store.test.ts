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

import type { EditedConcept, EditedTerm } from "./edited-concept";

import { GlossaryConceptStore } from "./glossary-concept-store";

function createTerm(overrides: Partial<EditedTerm> = {}): EditedTerm {
  return {
    id: "term_1",
    locale: "en-US",
    term: "checkout",
    description: "",
    note: "",
    partOfSpeech: "",
    gender: null,
    termType: null,
    url: null,
    status: "preferred",
    caseSensitive: false,
    forbidden: false,
    createdAt: "2026-07-20T10:15:00.000Z",
    updatedAt: "2026-07-20T10:15:00.000Z",
    ...overrides,
  };
}

function createConcept(overrides: Partial<EditedConcept> = {}): EditedConcept {
  const terms = overrides.terms ?? [createTerm()];
  return {
    id: "con_1",
    primaryTerm: "checkout",
    subject: "",
    definition: "",
    translatable: true,
    note: "",
    url: null,
    ...overrides,
    terms,
  };
}

function createNewStore() {
  return new GlossaryConceptStore({ creating: true });
}

function createSavedStore() {
  return new GlossaryConceptStore({ creating: false });
}

describe("GlossaryConceptStore", () => {
  it("does not treat an empty new concept as unsaved", () => {
    const store = createNewStore();
    store.initializeNewConcept("en-US");

    expect(store.isCreatingConcept).toBe(true);
    expect(store.creatingTermDrafts).toHaveLength(1);
    expect(store.sourceTermText).toBe("");
    expect(store.isDirty).toBe(true);
    expect(store.hasUnsavedChanges).toBe(false);
    expect(store.canSave).toBe(false);
  });

  it("adds the source term's row once the glossary's source language loads", () => {
    const store = createNewStore();
    store.initializeNewConcept("");
    expect(store.creatingTermDrafts).toHaveLength(0);

    store.updateConceptDraft({ subject: "Payments" });
    store.initializeNewConcept("en-US");

    expect(store.creatingTermDrafts.map((draft) => draft.locale)).toEqual(["en-US"]);
    expect(store.conceptDraft.subject).toBe("Payments");

    store.initializeNewConcept("en-US");
    expect(store.creatingTermDrafts).toHaveLength(1);
  });

  it("asks about leaving only after a new concept field is filled", () => {
    const store = createNewStore();
    store.initializeNewConcept("en-US");

    store.updateCreatingTermDraft(store.creatingTermDrafts[0]!.id, { term: "checkout" });
    expect(store.sourceTermText).toBe("checkout");
    expect(store.hasUnsavedChanges).toBe(true);
    expect(store.canSave).toBe(true);

    store.updateConceptDraft({ subject: "Payments" });
    store.updateCreatingTermDraft(store.creatingTermDrafts[0]!.id, { term: "" });
    expect(store.sourceTermText).toBe("");
    expect(store.hasUnsavedChanges).toBe(true);
    expect(store.canSave).toBe(false);
  });

  it("builds a create payload from the source term and extra locales", () => {
    const store = createNewStore();
    store.initializeNewConcept("en-US");
    store.updateCreatingTermDraft(store.creatingTermDrafts[0]!.id, { term: "checkout" });
    store.updateConceptDraft({ subject: "Payments", definition: "Pay flow" });
    store.addCreatingTerm("fr-FR", "new-fr");
    store.updateCreatingTermDraft("new-fr", {
      term: "paiement",
      partOfSpeech: "noun",
      pronunciation: "pay-MAHN",
    });

    expect(store.buildCreateBody()).toEqual({
      figure: null,
      primaryTerm: "checkout",
      subject: "Payments",
      definition: "Pay flow",
      translatable: true,
      note: "",
      url: undefined,
      terms: [
        {
          locale: "en-US",
          term: "checkout",
          partOfSpeech: undefined,
          gender: null,
          termType: null,
          status: "draft",
          description: "",
          note: "",
          url: "",
          pronunciation: "",
          caseSensitive: undefined,
          forbidden: false,
          includeWordForms: undefined,
        },
        {
          locale: "fr-FR",
          term: "paiement",
          partOfSpeech: "noun",
          gender: null,
          termType: null,
          status: "draft",
          description: "",
          note: "",
          url: "",
          pronunciation: "pay-MAHN",
          caseSensitive: undefined,
          forbidden: false,
          includeWordForms: undefined,
        },
      ],
    });
  });

  it("hydrates a saved concept once and merges later term pages", () => {
    const store = createSavedStore();
    const firstTerm = createTerm();
    store.hydrateFromServer(createConcept({ terms: [firstTerm] }));
    store.updateTermDraft(firstTerm.id, { description: "Keep me" });

    const secondTerm = createTerm({
      id: "term_2",
      locale: "fr-FR",
      term: "paiement",
      status: "draft",
    });
    store.hydrateFromServer(createConcept({ terms: [firstTerm, secondTerm] }));

    expect(store.termDrafts[firstTerm.id]?.description).toBe("Keep me");
    expect(store.termDrafts[secondTerm.id]?.term).toBe("paiement");
    expect(store.termGroups.map((group) => group.locale)).toEqual(["en-US", "fr-FR"]);
  });

  it("marks a saved concept dirty for concept, term, or pending-term edits", () => {
    const conceptStore = createSavedStore();
    const termStore = createSavedStore();
    const pendingStore = createSavedStore();
    const term = createTerm();
    const concept = createConcept({ terms: [term] });
    conceptStore.setSourceLocale("en-US");
    termStore.setSourceLocale("en-US");
    pendingStore.setSourceLocale("en-US");
    conceptStore.hydrateFromServer(concept);
    termStore.hydrateFromServer(concept);
    pendingStore.hydrateFromServer(concept);

    expect(conceptStore.hasUnsavedChanges).toBe(false);
    expect(conceptStore.isDirty).toBe(false);

    conceptStore.updateConceptDraft({ definition: "Pay page" });
    expect(conceptStore.conceptIsDirty).toBe(true);
    expect(conceptStore.hasUnsavedChanges).toBe(true);

    termStore.updateTermDraft(term.id, { note: "Preferred" });
    expect(termStore.termsAreDirty).toBe(true);
    expect(termStore.isTermDirty(term)).toBe(true);

    pendingStore.startNewTerm("de-DE");
    expect(pendingStore.hasUnsavedChanges).toBe(false);
    pendingStore.updateNewTermDraft({ description: "Used on the payment page" });
    expect(pendingStore.hasUnsavedChanges).toBe(true);
    expect(pendingStore.newTermIsDirty).toBe(false);
    expect(pendingStore.canSave).toBe(false);
  });

  it("blocks term pagination while dirty and resets the cursor on language filter", () => {
    const store = createSavedStore();
    store.setSourceLocale("en-US");
    store.hydrateFromServer(createConcept());

    store.goToNextTermPage("term-page-2");
    expect(store.termCursor).toBe("term-page-2");

    store.updateConceptDraft({ subject: "Commerce" });
    store.goToNextTermPage("term-page-3");
    expect(store.termCursor).toBe("term-page-2");
    store.goToPreviousTermPage();
    expect(store.termCursor).toBe("term-page-2");

    store.setLanguageFilter("French");
    expect(store.languageFilter).toBe("French");
    expect(store.termCursor).toBeUndefined();
    expect(store.resolvedTermLocaleFilter(["en-US", "fr-FR"])).toBeUndefined();
    store.setLanguageFilter("fr-FR");
    expect(store.resolvedTermLocaleFilter(["en-US", "fr-FR"])).toBe("fr-FR");
  });

  it("builds an update payload that preserves omitted terms and deleted ids", () => {
    const store = createSavedStore();
    const kept = createTerm();
    const removed = createTerm({
      id: "term_2",
      locale: "fr-FR",
      term: "paiement",
      status: "draft",
    });
    store.setSourceLocale("en-US");
    store.hydrateFromServer(createConcept({ terms: [kept, removed] }));
    store.updateTermDraft(kept.id, {
      term: "Checkout",
      partOfSpeech: "noun",
      pronunciation: "CHECK-out",
    });
    store.markTermForDeletion(removed.id);
    // The row stays until Save, with Undo.
    expect(store.termGroups.flatMap((group) => group.terms)).toHaveLength(2);
    store.restoreTerm(removed.id);
    expect(store.buildUpdateBody().deletedTermIds ?? []).toEqual([]);
    store.markTermForDeletion(removed.id);
    store.startNewTerm("de-DE");
    store.updateNewTermDraft({ term: "Kasse", status: "preferred" });

    expect(store.buildUpdateBody()).toEqual({
      figure: null,
      primaryTerm: "Checkout",
      subject: "",
      definition: "",
      translatable: true,
      note: "",
      url: undefined,
      preserveOmittedTerms: true,
      deletedTermIds: ["term_2"],
      terms: [
        {
          id: "term_1",
          locale: "en-US",
          term: "Checkout",
          partOfSpeech: "noun",
          gender: null,
          termType: null,
          status: "preferred",
          description: "",
          note: "",
          url: "",
          pronunciation: "CHECK-out",
          caseSensitive: false,
          includeWordForms: true,
          forbidden: false,
        },
        {
          locale: "de-DE",
          term: "Kasse",
          partOfSpeech: undefined,
          gender: null,
          termType: null,
          status: "preferred",
          description: "",
          note: "",
          url: "",
          pronunciation: "",
          caseSensitive: undefined,
          includeWordForms: undefined,
          forbidden: false,
        },
      ],
    });
  });

  it("clears drafts after a successful save", () => {
    const store = createSavedStore();
    store.setSourceLocale("en-US");
    store.hydrateFromServer(createConcept());
    store.updateConceptDraft({ definition: "Old" });
    store.startNewTerm("fr-FR");

    const saved = createConcept({
      definition: "Pay flow",
      terms: [createTerm(), createTerm({ id: "term_fr", locale: "fr-FR", term: "paiement" })],
    });
    store.applySavedConcept(saved);

    expect(store.conceptDraft.definition).toBe("Pay flow");
    expect(store.newTermLocale).toBeNull();
    expect(store.creatingTermDrafts).toEqual([]);
    expect(store.hasUnsavedChanges).toBe(false);
    expect(store.termDrafts.term_fr?.term).toBe("paiement");
  });

  it("sends matching settings only once someone picks them", () => {
    const store = new GlossaryConceptStore({ creating: true });
    store.updateNewTermDraft({ term: "Kasse", caseSensitive: true });
    expect(store.newTermDraft.caseSensitive).toBe(true);
    expect(store.newTermDraft.includeWordForms).toBeNull();
  });

  it("saves a new picture, keeps one that is there and takes one away", () => {
    const store = createSavedStore();
    store.setSourceLocale("en-US");
    store.hydrateFromServer(createConcept({ figure: "file_old" }));
    expect(store.isDirty).toBe(false);
    expect(store.buildUpdateBody().figure).toBe("file_old");

    store.updateConceptDraft({ figure: "file_new" });
    expect(store.canSave).toBe(true);
    expect(store.buildUpdateBody().figure).toBe("file_new");

    store.updateConceptDraft({ figure: "" });
    expect(store.canSave).toBe(true);
    expect(store.buildUpdateBody().figure).toBeNull();
  });

  it("waits for a picture that is still uploading", () => {
    const store = createSavedStore();
    store.setSourceLocale("en-US");
    store.hydrateFromServer(createConcept());
    store.updateConceptDraft({ subject: "Payments" });
    store.setUploadingPicture(true);
    expect(store.canSave).toBe(false);
    store.setUploadingPicture(false);
    expect(store.canSave).toBe(true);
  });
});
