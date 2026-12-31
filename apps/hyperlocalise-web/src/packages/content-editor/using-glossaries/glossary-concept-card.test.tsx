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

import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";
import { defaultProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import type { ContentEditorGlossaryConcept } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorGlossaryConceptCard } from "./glossary-concept-card";
import {
  matchedGlossaryConceptFixture,
  sourceOnlyGlossaryConceptFixture,
} from "./glossary-concept-card.fixture";

function renderCard(concept: ContentEditorGlossaryConcept) {
  renderWithIntl(
    <ContentEditorGlossaryConceptCard
      concept={concept}
      expanded
      onToggle={() => undefined}
      renderLink={({ children, ...link }) => <a {...link}>{children}</a>}
    />,
  );
}

describe("ContentEditorGlossaryConceptCard", () => {
  it("shows the note of the concept and of a term", () => {
    renderCard(matchedGlossaryConceptFixture);

    const card = within(screen.getByRole("article"));
    expect(card.getAllByText("Note")).toHaveLength(2);
    expect(
      card.getByText("Never use it for a customer who buys for their own team."),
    ).toBeInTheDocument();
    expect(card.getByText("Lower case in the middle of a sentence.")).toBeInTheDocument();
  });

  it("shows a concept's note when it has no definition or subject", () => {
    renderCard({ ...sourceOnlyGlossaryConceptFixture, note: "Keep it short." });

    expect(screen.getByText("Keep it short.")).toBeInTheDocument();
  });

  it("leaves out empty notes", () => {
    renderCard({ ...sourceOnlyGlossaryConceptFixture, note: "  \n" });

    expect(screen.queryByText("Note")).not.toBeInTheDocument();
  });

  it("shows the glossary's icon beside its name, or the automatic one of its id", () => {
    const tile = (concept: ContentEditorGlossaryConcept) => {
      renderCard({ ...concept, id: concept.glossaryId });
      return screen
        .getByText(concept.glossaryName)
        .parentElement!.querySelector<HTMLElement>('[data-slot="project-icon-tile"]')!;
    };
    const brand = tile({
      ...sourceOnlyGlossaryConceptFixture,
      glossaryId: "glossary-brand",
      glossaryName: "Brand",
      glossaryIcon: { type: "emoji", emoji: "🎨", color: "blush" },
    });
    expect(brand.dataset.color).toBe("blush");
    expect(brand.textContent).toBe("🎨");

    // From a service that doesn't send icons yet.
    const legal = tile({
      ...sourceOnlyGlossaryConceptFixture,
      glossaryId: "glossary-legal",
      glossaryName: "Legal",
      glossaryIcon: undefined,
    });
    expect(legal.dataset.color).toBe(defaultProjectIcon("glossary-legal").color);
  });
});
