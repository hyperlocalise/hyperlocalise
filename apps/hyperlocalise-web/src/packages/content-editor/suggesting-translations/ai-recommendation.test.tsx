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
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";
import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorEditorAiRecommendation } from "./ai-recommendation";

const intelligence: ContentEditorSegmentIntelligence = { glossaryTerms: [] };

describe("ContentEditorEditorAiRecommendation", () => {
  it("does not offer a new recommendation after a refusal for used-up AI credit", () => {
    renderWithIntl(
      <ContentEditorEditorAiRecommendation
        intelligence={intelligence}
        isLoading={false}
        error="Your workspace has used all of its AI credit."
        aiCreditExhausted
        onGenerateAiRecommendation={vi.fn()}
      />,
    );

    expect(screen.getByText("Your workspace has used all of its AI credit.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Get recommendation/i })).not.toBeInTheDocument();
  });

  it("still offers a new recommendation after other failures", () => {
    renderWithIntl(
      <ContentEditorEditorAiRecommendation
        intelligence={intelligence}
        isLoading={false}
        error="Model unavailable"
        onGenerateAiRecommendation={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /Get recommendation/i })).toBeInTheDocument();
  });
});
