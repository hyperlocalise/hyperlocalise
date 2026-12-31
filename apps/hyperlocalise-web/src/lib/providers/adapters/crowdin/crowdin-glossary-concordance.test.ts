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

import type { TmsGlossaryMatch, TmsGlossaryMatchTerm } from "@/lib/go-svc/go-svc-tms-api";
import { hasGlossaryExpectedTarget } from "@/lib/providers/contracts/glossary-match";

import {
  sortCrowdinConcordanceMatches,
  toNormalizedCrowdinGlossaryMatch,
} from "./crowdin-glossary-concordance";

function term(overrides: Partial<TmsGlossaryMatchTerm>): TmsGlossaryMatchTerm {
  return {
    id: "11",
    language: "en",
    text: "Dashboard",
    description: null,
    status: "preferred",
    type: null,
    partOfSpeech: null,
    gender: null,
    note: null,
    ...overrides,
  };
}

function normalize(match: Partial<TmsGlossaryMatch>) {
  return toNormalizedCrowdinGlossaryMatch({
    match: {
      externalGlossaryId: "7",
      glossaryName: "Product terms",
      externalConceptId: "3",
      subject: "UI",
      definition: "A page",
      note: null,
      translatable: true,
      forbidden: false,
      caseSensitive: false,
      sourceTerms: [term({})],
      targetTerms: [],
      ...match,
    },
    index: 1,
    resourceId: "glossary-1",
    glossaryName: "Attached name",
    sourceLocale: "en-US",
    targetLocale: "fr-FR",
  });
}

describe("toNormalizedCrowdinGlossaryMatch", () => {
  it("maps the concept, in the locales that were asked for", () => {
    expect(
      normalize({ targetTerms: [term({ id: "12", language: "fr", text: " Tableau " })] }),
    ).toMatchObject({
      sourceTerm: "Dashboard",
      targetTerm: "Tableau",
      glossaryId: "glossary-1",
      glossaryName: "Attached name",
      externalResourceId: "7",
      externalConceptId: "3",
      externalTermId: "11",
      matchSource: "live_provider",
      rank: 0.99,
      concept: {
        id: "3",
        primaryTerm: "Dashboard",
        subject: "UI",
        definition: "A page",
        glossaryUrl: null,
        sourceTerms: [{ id: "11", locale: "en-US", preferred: true }],
        targetTerms: [{ id: "12", locale: "fr-FR" }],
      },
    });
  });

  it("keeps the notes of the concept and of its terms", () => {
    const match = normalize({
      note: "Never the car part",
      targetTerms: [term({ id: "12", language: "fr", text: "Tableau", note: "Lower case" })],
    });
    expect(match?.concept).toMatchObject({
      note: "Never the car part",
      targetTerms: [{ note: "Lower case" }],
    });
  });

  it("flags a forbidden target term", () => {
    const match = normalize({
      targetTerms: [term({ id: "12", language: "fr", text: "Bord", status: "forbidden" })],
    });
    expect(match?.termStatus).toEqual({ forbidden: true, preferred: false });
    expect(match?.concept?.targetTerms[0]).toMatchObject({ forbidden: true, preferred: false });
  });

  it("expects the source text for a concept that is kept untranslated", () => {
    const match = normalize({
      translatable: false,
      targetTerms: [term({ id: "12", language: "fr", text: "Tableau" })],
    });
    expect(match).toMatchObject({ targetTerm: "Dashboard", concept: { translatable: false } });
    expect(hasGlossaryExpectedTarget(match!)).toBe(true);
  });

  it("keeps a concept that has no target term yet", () => {
    const match = normalize({});
    expect(match).toMatchObject({ targetTerm: "", concept: { targetTerms: [] } });
    expect(hasGlossaryExpectedTarget(match!)).toBe(false);
  });

  it("names a concept after its first term when the TMS gives no concept", () => {
    expect(normalize({ externalConceptId: null })?.concept?.id).toBe("11");
  });

  it("drops a concept without a source term", () => {
    expect(normalize({ sourceTerms: [term({ language: "de" })] })).toBeNull();
  });
});

describe("sortCrowdinConcordanceMatches", () => {
  it("ranks expected-target matches ahead of source-only matches", () => {
    const sourceOnly = normalize({})!;
    const translated = normalize({
      targetTerms: [term({ id: "12", language: "fr", text: "Tableau" })],
    })!;

    expect(sortCrowdinConcordanceMatches([{ ...sourceOnly, rank: 1 }, translated], 10)).toEqual([
      translated,
      { ...sourceOnly, rank: 1 },
    ]);
    expect(sortCrowdinConcordanceMatches([sourceOnly, translated], 1)).toEqual([translated]);
  });
});
