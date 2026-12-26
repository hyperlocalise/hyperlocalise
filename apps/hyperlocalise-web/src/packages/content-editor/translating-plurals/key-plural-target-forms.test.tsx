// @vitest-environment happy-dom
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
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorKeyPluralTargetForms } from "./key-plural-forms";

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
    renderWithIntl(
      <ContentEditorKeyPluralTargetForms
        forms={[form("one", "one"), form("other", "other", { outsideTask: true })]}
        locale="fr"
        focusedFormId="one"
        editable
        onFocusForm={vi.fn()}
        onFormChange={vi.fn()}
      />,
    );

    const fields = screen.getAllByRole("textbox");
    expect(fields).toHaveLength(2);
    expect(fields[0]).toBeEnabled();
    expect(fields[1]).toBeDisabled();
    expect(screen.getAllByText("Not in your task")).toHaveLength(1);
  });
});
