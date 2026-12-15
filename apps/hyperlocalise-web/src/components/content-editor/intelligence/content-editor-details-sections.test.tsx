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
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import {
  ContentEditorDetailsSection,
  ContentEditorDetailsSectionsProvider,
} from "./content-editor-details-sections";

function renderSection({ standalone }: { standalone: boolean }) {
  renderWithContentEditorProviders(
    <ContentEditorDetailsSectionsProvider resetKey="k1" standalone={standalone}>
      <ContentEditorDetailsSection
        sectionId="tm"
        title="Translation memory"
        badge={<span>3 matches</span>}
        action={<button type="button">Search</button>}
      >
        <p>Match list</p>
      </ContentEditorDetailsSection>
    </ContentEditorDetailsSectionsProvider>,
  );
}

describe("ContentEditorDetailsSection", () => {
  afterEach(() => cleanup());

  it("leaves the count to the panel's tab when it is a panel of its own", () => {
    renderSection({ standalone: true });

    expect(screen.queryByText("3 matches")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByText("Match list")).toBeInTheDocument();
  });

  it("keeps the count in the card header inside the Details panel", () => {
    renderSection({ standalone: false });

    expect(screen.getByText("3 matches")).toBeInTheDocument();
  });
});
