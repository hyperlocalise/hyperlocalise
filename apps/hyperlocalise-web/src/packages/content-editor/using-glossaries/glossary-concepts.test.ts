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

import type { ContentEditorGlossaryConcept } from "@/packages/strings/describing-strings/string-types";

import {
  contentEditorGlossaryConceptHasTargetLocaleTerm,
  hasNotRecommendedGlossaryTerm,
  isCatGlossaryConceptVisibleForTargetLocale,
} from "./glossary-concepts";

const translatableWithVi: Pick<ContentEditorGlossaryConcept, "translatable" | "targetTerms"> = {
  translatable: true,
  targetTerms: [{ id: "amount-vi", locale: "vi-VN", text: "Số tiền" }],
};

const translatableSourceOnly: Pick<ContentEditorGlossaryConcept, "translatable" | "targetTerms"> = {
  translatable: true,
  targetTerms: [],
};

const untranslatableConcept: Pick<ContentEditorGlossaryConcept, "translatable" | "targetTerms"> = {
  translatable: false,
  targetTerms: [],
};

describe("contentEditorGlossaryConceptHasTargetLocaleTerm", () => {
  it("matches canonical target locales", () => {
    expect(contentEditorGlossaryConceptHasTargetLocaleTerm(translatableWithVi, "vi-vn")).toBe(true);
    expect(contentEditorGlossaryConceptHasTargetLocaleTerm(translatableWithVi, "ja-JP")).toBe(
      false,
    );
  });
});

describe("isCatGlossaryConceptVisibleForTargetLocale", () => {
  it("shows translatable concepts only when a target-locale term exists", () => {
    expect(isCatGlossaryConceptVisibleForTargetLocale(translatableWithVi, "vi-VN")).toBe(true);
    expect(isCatGlossaryConceptVisibleForTargetLocale(translatableSourceOnly, "vi-VN")).toBe(false);
  });

  it("shows untranslatable concepts without a target term", () => {
    expect(isCatGlossaryConceptVisibleForTargetLocale(untranslatableConcept, "vi-VN")).toBe(true);
  });

  it("shows all concepts when no target locale is set", () => {
    expect(isCatGlossaryConceptVisibleForTargetLocale(translatableSourceOnly, undefined)).toBe(
      true,
    );
  });
});

describe("hasNotRecommendedGlossaryTerm", () => {
  const preferred = { id: "a", locale: "vi-VN", text: "Số tiền", status: "preferred" };
  const banned = { id: "b", locale: "vi-VN", text: "Tổng", status: "not_recommended" };

  it("looks at the terms of both languages", () => {
    expect(
      hasNotRecommendedGlossaryTerm({ sourceTerms: [preferred], targetTerms: [preferred] }),
    ).toBe(false);
    expect(
      hasNotRecommendedGlossaryTerm({ sourceTerms: [preferred], targetTerms: [preferred, banned] }),
    ).toBe(true);
    expect(hasNotRecommendedGlossaryTerm({ sourceTerms: [banned], targetTerms: [] })).toBe(true);
  });

  it("leaves out the translations of a term that stays in the source language", () => {
    expect(
      hasNotRecommendedGlossaryTerm({
        translatable: false,
        sourceTerms: [preferred],
        targetTerms: [banned],
      }),
    ).toBe(false);
  });
});
