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
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import { CONTENT_EDITOR_TM_MATCH_DETAILS } from "./tm-match-details";
import { ContentEditorTmMatchDetailsMenu } from "./tm-match-details-menu";
import { ContentEditorTmMatchList } from "./tm-match-list";

const match: ContentEditorTranslationMemoryMatch = {
  id: "match",
  sourceText: "Pay 20 invoices",
  targetText: "Payer 30 factures",
  originalTargetText: "Payer 20 factures",
  matchPercent: 85,
  matchPenalty: 10,
  matchKind: "fuzzy",
  matchLocale: "fr-FR",
  contextLabel: "Product memory",
  needsReview: true,
  provenance: {
    approvedBy: "Ada Lovelace",
    projectName: "Mobile app",
    lastChangedAt: "2026-12-03T12:00:00.000Z",
  },
};

const DETAIL_TEXTS = {
  source: "Pay 20 invoices",
  memory: "Product memory",
  kind: "Fuzzy match",
  penalty: "10% penalty",
  adapted: "Numbers and tags updated",
  person: "Approved by Ada Lovelace",
  project: "Project: Mobile app",
  changed: "Changed Dec 3, 2026",
};

describe("ContentEditorTmMatchList details", () => {
  it.each(CONTENT_EDITOR_TM_MATCH_DETAILS)("leaves out only the hidden detail: %s", (hidden) => {
    renderWithIntl(<ContentEditorTmMatchList matches={[match]} hiddenDetails={[hidden]} />);

    for (const detail of CONTENT_EDITOR_TM_MATCH_DETAILS) {
      expect(screen.queryAllByText(DETAIL_TEXTS[detail])).toHaveLength(detail === hidden ? 0 : 1);
    }
  });

  it("keeps the translation, the score and the warnings when every detail is hidden", () => {
    renderWithIntl(
      <ContentEditorTmMatchList
        matches={[match]}
        hiddenDetails={CONTENT_EDITOR_TM_MATCH_DETAILS}
      />,
    );

    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("Payer 30 factures");
    expect(row).toHaveTextContent("85%");
    expect(row).toHaveTextContent("Needs review");
    expect(row).toHaveTextContent("From French (France)");
  });

  it("says who added a match that nobody is known to have approved", () => {
    renderWithIntl(
      <ContentEditorTmMatchList
        matches={[{ ...match, provenance: { addedBy: "Grace Hopper" } }]}
      />,
    );
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("Added by Grace Hopper");
    expect(row).not.toHaveTextContent("Project:");
    expect(row).not.toHaveTextContent("Changed");
  });

  it("offers Show more for a long source only while the source shows", () => {
    const long = { ...match, sourceText: "Pay the invoice. ".repeat(20) };
    const { unmount } = renderWithIntl(<ContentEditorTmMatchList matches={[long]} />);
    expect(screen.getByRole("button", { name: "Show more" })).toBeInTheDocument();
    unmount();

    renderWithIntl(<ContentEditorTmMatchList matches={[long]} hiddenDetails={["source"]} />);
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });
});

describe("ContentEditorTmMatchDetailsMenu", () => {
  it("ticks what shows, and stays open for the next change", async () => {
    const onShownChange = vi.fn();
    renderWithIntl(
      <ContentEditorTmMatchDetailsMenu hidden={["memory"]} onShownChange={onShownChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Match details" }));

    const memory = await screen.findByRole("menuitemcheckbox", { name: "Memory name" });
    const source = screen.getByRole("menuitemcheckbox", { name: "Source text" });
    expect(memory).not.toBeChecked();
    expect(source).toBeChecked();

    await userEvent.click(memory);
    await userEvent.click(source);
    expect(onShownChange.mock.calls).toEqual([
      ["memory", true],
      ["source", false],
    ]);
  });
});
