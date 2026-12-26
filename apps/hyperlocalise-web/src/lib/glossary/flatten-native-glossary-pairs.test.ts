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

import { sourceContainsTerm } from "./validate-glossary-terms-in-translation";
import {
  flattenNativeConceptTermsToPairs,
  type NativeConceptGroup,
} from "./flatten-native-glossary-pairs";

function baseTerm(overrides: Partial<NativeConceptGroup["terms"][number]> = {}) {
  return {
    id: "term-1",
    locale: "en",
    term: "checkout",
    status: "preferred",
    description: "",
    partOfSpeech: "",
    caseSensitive: false,
    provenance: "manual",
    reviewStatus: "approved",
    ...overrides,
  };
}

describe("flattenNativeConceptTermsToPairs", () => {
  it("returns preferred target pairs and marks not_recommended alternatives as forbidden", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-1",
        glossaryId: "glossary-1",
        glossaryName: "Commerce",
        translatable: true,
        terms: [
          baseTerm({ id: "source-1", locale: "en", term: "checkout", status: "preferred" }),
          {
            ...baseTerm({
              id: "target-preferred",
              locale: "fr",
              term: "paiement",
              status: "preferred",
            }),
          },
          {
            ...baseTerm({
              id: "target-deprecated",
              locale: "fr",
              term: "caisse",
              status: "not_recommended",
            }),
          },
        ],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en",
      targetLocales: ["fr"],
    });

    expect(pairs).toEqual([
      expect.objectContaining({
        conceptId: "concept-1",
        sourceTerm: "checkout",
        targetTerm: "paiement",
        targetLocale: "fr",
        status: "preferred",
        forbidden: false,
      }),
      expect.objectContaining({
        conceptId: "concept-1",
        sourceTerm: "checkout",
        targetTerm: "caisse",
        targetLocale: "fr",
        status: "not_recommended",
        forbidden: true,
      }),
    ]);
  });

  it("accepts admitted terms on the preferred pair and falls back to the language's terms", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-1",
        glossaryId: "glossary-1",
        glossaryName: "Commerce",
        translatable: true,
        terms: [
          baseTerm({ id: "source-1", locale: "en", term: "account", status: "preferred" }),
          baseTerm({ id: "de-preferred", locale: "de", term: "Konto", status: "preferred" }),
          baseTerm({ id: "de-admitted", locale: "de", term: "Account", status: "admitted" }),
          baseTerm({
            id: "de-deprecated",
            locale: "de",
            term: "Zugang",
            status: "not_recommended",
          }),
        ],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en-US",
      targetLocales: ["de-DE"],
    });

    expect(pairs).toEqual([
      expect.objectContaining({
        sourceTerm: "account",
        targetTerm: "Konto",
        targetLocale: "de-DE",
        forbidden: false,
        acceptedTargetTerms: ["Account"],
      }),
      expect.objectContaining({
        targetTerm: "Zugang",
        targetLocale: "de-DE",
        forbidden: true,
      }),
    ]);
  });

  it("synthesizes source-to-source pairs for non-translatable concepts", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-1",
        glossaryId: "glossary-1",
        glossaryName: "Brand",
        translatable: false,
        terms: [baseTerm({ id: "source-1", locale: "en", term: "Hyperlocalise" })],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en",
      targetLocales: ["fr", "de"],
    });

    expect(pairs).toEqual([
      expect.objectContaining({
        sourceTerm: "Hyperlocalise",
        targetTerm: "Hyperlocalise",
        targetLocale: "de",
        forbidden: false,
      }),
      expect.objectContaining({
        sourceTerm: "Hyperlocalise",
        targetTerm: "Hyperlocalise",
        targetLocale: "fr",
        forbidden: false,
      }),
    ]);
  });

  it("does not mark a preferred source pair forbidden because a synonym is not_recommended", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-1",
        glossaryId: "glossary-1",
        glossaryName: "Commerce",
        translatable: true,
        terms: [
          baseTerm({ id: "source-preferred", locale: "en", term: "checkout", status: "preferred" }),
          baseTerm({
            id: "source-deprecated",
            locale: "en",
            term: "cart",
            status: "not_recommended",
          }),
          baseTerm({
            id: "target-preferred",
            locale: "fr",
            term: "paiement",
            status: "preferred",
          }),
        ],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en",
      targetLocales: ["fr"],
    });

    expect(pairs).toEqual([
      expect.objectContaining({
        sourceTerm: "cart",
        targetTerm: "paiement",
        forbidden: true,
      }),
      expect.objectContaining({
        sourceTerm: "checkout",
        targetTerm: "paiement",
        forbidden: false,
      }),
    ]);
  });

  it("marks a preferred target forbidden when the matched source term is prohibited", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-1",
        glossaryId: "glossary-1",
        glossaryName: "Commerce",
        translatable: true,
        terms: [
          baseTerm({
            id: "source-1",
            locale: "en",
            term: "checkout",
            status: "preferred",
            forbidden: true,
          }),
          baseTerm({
            id: "target-preferred",
            locale: "fr",
            term: "paiement",
            status: "preferred",
          }),
        ],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en",
      targetLocales: ["fr"],
    });

    expect(pairs).toEqual([
      expect.objectContaining({
        sourceTerm: "checkout",
        targetTerm: "paiement",
        status: "preferred",
        forbidden: true,
      }),
    ]);
  });

  it("sorts flattened pairs by glossary attachment priority", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-low",
        glossaryId: "glossary-low",
        glossaryName: "Low Priority",
        translatable: true,
        terms: [
          baseTerm({ id: "low-source", locale: "en", term: "zebra" }),
          baseTerm({ id: "low-target", locale: "fr", term: "zebre", status: "preferred" }),
        ],
      },
      {
        conceptId: "concept-high",
        glossaryId: "glossary-high",
        glossaryName: "High Priority",
        translatable: true,
        terms: [
          baseTerm({ id: "high-source", locale: "en", term: "alpha" }),
          baseTerm({ id: "high-target", locale: "fr", term: "alpha-fr", status: "preferred" }),
        ],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en",
      targetLocales: ["fr"],
      glossaryPriority: new Map([
        ["glossary-high", 1],
        ["glossary-low", 2],
      ]),
    });

    expect(pairs.map((pair) => pair.glossaryId)).toEqual(["glossary-high", "glossary-low"]);
  });

  it("applies priority only to text the higher-priority term matches", () => {
    const concept = (glossaryId: string, term: string, target: string, caseSensitive: boolean) => ({
      conceptId: glossaryId,
      glossaryId,
      glossaryName: glossaryId,
      translatable: true,
      terms: [
        baseTerm({ id: `${glossaryId}-en`, locale: "en", term, caseSensitive }),
        baseTerm({ id: `${glossaryId}-fr`, locale: "fr", term: target, status: "preferred" }),
      ],
    });
    const targets = (concepts: NativeConceptGroup[], sourceText: string) =>
      flattenNativeConceptTermsToPairs({
        concepts,
        sourceLocale: "en",
        targetLocales: ["fr"],
        glossaryPriority: new Map([
          ["brand", 0],
          ["food", 1],
        ]),
      })
        .filter((pair) => sourceContainsTerm(sourceText, pair))
        .map((pair) => pair.targetTerm);

    const narrowWins = [
      concept("brand", "Apple", "Apple", true),
      concept("food", "apple", "pomme", false),
    ];
    expect(targets(narrowWins, "Eat an apple")).toEqual(["pomme"]);
    expect(targets(narrowWins, "Buy an Apple")).toEqual(["Apple"]);
    const broadWins = [
      concept("brand", "Apple", "Apple", false),
      concept("food", "apple", "pomme", true),
    ];
    expect(targets(broadWins, "Eat an apple")).toEqual(["Apple"]);
  });

  it("sorts required target pairs before forbidden alternatives", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-1",
        glossaryId: "glossary-1",
        glossaryName: "Commerce",
        translatable: true,
        terms: [
          baseTerm({ id: "source-1", locale: "en", term: "checkout", status: "preferred" }),
          baseTerm({
            id: "target-preferred",
            locale: "fr",
            term: "paiement",
            status: "preferred",
          }),
          baseTerm({
            id: "target-deprecated",
            locale: "fr",
            term: "caisse",
            status: "not_recommended",
          }),
        ],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en",
      targetLocales: ["fr"],
      glossaryPriority: new Map([["glossary-1", 1]]),
    });

    expect(pairs.map((pair) => pair.targetTerm)).toEqual(["paiement", "caisse"]);
  });

  it("uses the other term and bans an admitted term that is marked forbidden", () => {
    const pairs = flattenNativeConceptTermsToPairs({
      concepts: [
        {
          conceptId: "concept-1",
          glossaryId: "glossary-1",
          glossaryName: "Commerce",
          translatable: true,
          terms: [
            baseTerm({ id: "source-1", locale: "en", term: "cart", status: "preferred" }),
            baseTerm({
              id: "target-banned",
              locale: "fr",
              term: "chariot",
              status: "admitted",
              forbidden: true,
            }),
            baseTerm({ id: "target-usable", locale: "fr", term: "panier", status: "admitted" }),
          ],
        },
      ],
      sourceLocale: "en",
      targetLocales: ["fr"],
    });

    expect(pairs).toEqual([
      expect.objectContaining({ targetTerm: "panier", forbidden: false }),
      expect.objectContaining({ targetTerm: "chariot", forbidden: true }),
    ]);
  });

  it("marks a stored forbidden flag even when status is preferred", () => {
    const concepts: NativeConceptGroup[] = [
      {
        conceptId: "concept-1",
        glossaryId: "glossary-1",
        glossaryName: "Commerce",
        translatable: true,
        terms: [
          baseTerm({ id: "source-1", locale: "en", term: "checkout", status: "preferred" }),
          baseTerm({
            id: "target-preferred",
            locale: "fr",
            term: "caisse",
            status: "preferred",
            forbidden: true,
          }),
        ],
      },
    ];

    const pairs = flattenNativeConceptTermsToPairs({
      concepts,
      sourceLocale: "en",
      targetLocales: ["fr"],
    });

    expect(pairs).toEqual([
      expect.objectContaining({
        sourceTerm: "checkout",
        targetTerm: "caisse",
        status: "preferred",
        forbidden: true,
      }),
    ]);
  });
});
