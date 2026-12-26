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
// @vitest-environment happy-dom

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";

import { matchedGlossaryConceptFixture } from "./glossary-concept-card.fixture";
import { ContentEditorGlossaryGuidance } from "./glossary-guidance";

const intelligenceWithConcept = {
  glossaryTerms: [],
  glossaryConcepts: [matchedGlossaryConceptFixture],
};

describe("ContentEditorGlossaryGuidance", () => {
  it("shows a skeleton while concordance loads", () => {
    renderWithIntl(
      <ContentEditorGlossaryGuidance
        renderGlossaryLink={({ children, ...link }) => <a {...link}>{children}</a>}
        intelligence={intelligenceWithConcept}
        isLoading
        segmentId="segment-1"
        sourceText="Reseller"
      />,
    );

    expect(screen.getByRole("region", { name: "Glossary guidance" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(
      screen.getByRole("status", { name: "Checking the glossary for matches" }),
    ).toBeInTheDocument();
  });

  it("follows the segment when the selection changes", () => {
    const { rerender } = renderWithIntl(
      <ContentEditorGlossaryGuidance
        renderGlossaryLink={({ children, ...link }) => <a {...link}>{children}</a>}
        intelligence={intelligenceWithConcept}
        segmentId="segment-1"
        sourceText="Reseller"
      />,
    );
    expect(screen.getAllByText("Reseller").length).toBeGreaterThan(0);

    rerender(
      <ContentEditorGlossaryGuidance
        renderGlossaryLink={({ children, ...link }) => <a {...link}>{children}</a>}
        intelligence={{ glossaryTerms: [], glossaryConcepts: [] }}
        segmentId="segment-2"
        sourceText="Checkout"
      />,
    );

    expect(screen.getByText('No glossary matches for "Checkout"')).toBeInTheDocument();
  });
});
