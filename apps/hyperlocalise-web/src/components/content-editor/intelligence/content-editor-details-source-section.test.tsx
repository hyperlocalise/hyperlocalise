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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import {
  ContentEditorSourceTextEditingContext,
  type ContentEditorSourceTextEditing,
} from "@/components/content-editor/segment/content-editor-source-text-editor";

import { ContentEditorDetailsSourceSection } from "./content-editor-details-section-views";

const editing: ContentEditorSourceTextEditing = {
  canEdit: true,
  offerSmallFix: false,
  isSaving: false,
  onSave: vi.fn<ContentEditorSourceTextEditing["onSave"]>(async () => undefined),
};

function renderSourceSection(props: { canEditTranslations?: boolean; isLocked?: boolean }) {
  renderWithContentEditorProviders(
    <ContentEditorSourceTextEditingContext.Provider value={editing}>
      <ContentEditorDetailsSourceSection
        intelligence={{ glossaryTerms: [] }}
        segmentId="key-1"
        sourceText="Sign in"
        sourceTextEditable
        canEditTranslations={props.canEditTranslations}
        isTranslationLocked
        isSourceLocked={props.isLocked}
      />
    </ContentEditorSourceTextEditingContext.Provider>,
  );
}

describe("ContentEditorDetailsSourceSection", () => {
  afterEach(() => cleanup());

  it("offers the source edit to someone who can edit the string", () => {
    renderSourceSection({ canEditTranslations: true });
    expect(screen.getByRole("button", { name: "Edit source text" })).toBeInTheDocument();
  });

  it("shows the source read-only without edit rights here, as the grid row does", () => {
    renderSourceSection({ canEditTranslations: false });
    expect(screen.getByText("Sign in")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit source text" })).not.toBeInTheDocument();
  });

  it("shows the source read-only on a locked string", () => {
    renderSourceSection({ canEditTranslations: true, isLocked: true });
    expect(screen.getByText("Sign in")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit source text" })).not.toBeInTheDocument();
  });
});
