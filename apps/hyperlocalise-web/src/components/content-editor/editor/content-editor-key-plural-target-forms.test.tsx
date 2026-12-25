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

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorEditorTargetSection } from "./content-editor-editor-target-section";
import { ContentEditorKeyPluralTargetForms } from "./content-editor-key-plural-forms";

function form(id: string, pluralCategory: string, extra: Partial<ContentEditorSegment> = {}) {
  return {
    id,
    index: 0,
    key: `items.${pluralCategory}`,
    sourceText: `%d item (${pluralCategory})`,
    targetText: "",
    sourceLocale: "en",
    targetLocale: "fr",
    status: "pending",
    pluralCategory,
    pluralBase: "items",
    ...extra,
  } satisfies ContentEditorSegment;
}

describe("ContentEditorKeyPluralTargetForms", () => {
  it("keeps a form outside the translator's task read-only, saying why", () => {
    render(
      <ContentEditorTestProviders>
        <ContentEditorKeyPluralTargetForms
          forms={[form("one", "one"), form("other", "other", { outsideTask: true })]}
          locale="fr"
          focusedFormId="one"
          editable
          onFocusForm={vi.fn()}
          onFormChange={vi.fn()}
        />
      </ContentEditorTestProviders>,
    );

    const fields = screen.getAllByRole("textbox");
    expect(fields).toHaveLength(2);
    expect(fields[0]).toBeEnabled();
    expect(fields[1]).toBeDisabled();
    expect(screen.getAllByText("Not in your task")).toHaveLength(1);
  });
});

describe("Edit string panel with a plural stored as a key per form", () => {
  it("shows a card per form, and writes and selects the form being edited", () => {
    const onPluralFormFocus = vi.fn();
    const onPluralFormChange = vi.fn();
    const forms = [
      form("one", "one", { targetText: "%d élément" }),
      form("other", "other", { sourceText: "%d items {name}" }),
    ];
    render(
      <ContentEditorTestProviders>
        <ContentEditorEditorTargetSection
          segment={forms[0]!}
          canEditTarget
          onTargetChange={vi.fn()}
          pluralForms={forms}
          onPluralFormFocus={onPluralFormFocus}
          onPluralFormChange={onPluralFormChange}
          onCopySource={vi.fn()}
          onClearTarget={vi.fn()}
        />
      </ContentEditorTestProviders>,
    );

    expect(screen.getByText("1 of 2 forms")).toBeInTheDocument();
    expect(screen.getAllByText("{name}")[0]?.parentElement).toHaveTextContent("%d items {name}");
    const other = screen.getByRole("textbox", { name: "Translation for the other form" });
    // Nothing is flagged on an empty form until one form has text; `one` has.
    expect(other).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Missing plural form")).toBeInTheDocument();

    fireEvent.focus(other);
    expect(onPluralFormFocus).toHaveBeenCalledWith("other");
    fireEvent.change(other, { target: { value: "%d éléments" } });
    expect(onPluralFormChange).toHaveBeenCalledWith("other", "%d éléments");

    fireEvent.click(screen.getByRole("button", { name: "{name}" }));
    expect(onPluralFormChange).toHaveBeenLastCalledWith("other", "{name}");
  });
});
