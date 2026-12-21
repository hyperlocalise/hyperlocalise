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
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorPluralSuggestionCoverage } from "./content-editor-plural-suggestion-coverage";

const target = {
  sourceText: "{count, plural, one {# item} other {# items}}",
  messageFormat: "icu",
  locale: "pl-PL",
};

function renderCoverage(suggestion: string) {
  return render(
    <ContentEditorTestProviders>
      <ContentEditorPluralSuggestionCoverage target={target} suggestion={suggestion} />
    </ContentEditorTestProviders>,
  );
}

describe("ContentEditorPluralSuggestionCoverage", () => {
  it("says which forms an English-shaped match fills", () => {
    renderCoverage("{count, plural, one {# element} other {# elementu}}");
    expect(
      screen.getByText("Fills one, other only. Using it keeps the text already in few, many."),
    ).toBeInTheDocument();
  });

  it("says nothing when every form is there, or the text is not a plural", () => {
    const { container } = renderCoverage(
      "{count, plural, one {# element} few {# elementy} many {# elementów} other {# elementu}}",
    );
    expect(container).toBeEmptyDOMElement();
    const plain = renderCoverage("# elementów");
    expect(plain.container).toBeEmptyDOMElement();
  });
});
