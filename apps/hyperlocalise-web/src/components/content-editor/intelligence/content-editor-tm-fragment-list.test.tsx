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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { registerContentEditorTargetInsert } from "@/components/content-editor/editor/content-editor-target-insert";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorTmFragmentList } from "./content-editor-tm-fragment-list";

const fragments = [
  { id: "a", sourceText: "the invoice", targetText: "la facture" },
  { id: "b", sourceText: "due date", targetText: "date d’échéance", needsReview: true },
];

describe("ContentEditorTmFragmentList", () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

  it("puts a translation at the cursor of the open target field", async () => {
    const insertAtCursor = vi.fn(() => true);
    cleanups.push(registerContentEditorTargetInsert(insertAtCursor));
    const onInsert = vi.fn();
    renderWithContentEditorProviders(
      <ContentEditorTmFragmentList fragments={fragments} onInsert={onInsert} />,
    );

    expect(screen.getByRole("region", { name: "Parts of this string" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")[1]).toHaveTextContent("Needs review");
    await userEvent.click(
      screen.getByRole("button", { name: "Insert the translation of “the invoice”" }),
    );
    expect(insertAtCursor).toHaveBeenCalledWith("la facture");
    expect(onInsert).not.toHaveBeenCalled();
  });

  it("adds it at the end when no target field is open", async () => {
    const onInsert = vi.fn();
    renderWithContentEditorProviders(
      <ContentEditorTmFragmentList fragments={fragments} onInsert={onInsert} />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Insert the translation of “due date”" }),
    );
    expect(onInsert).toHaveBeenCalledWith("date d’échéance");
  });

  it("only shows the parts where the string can't be edited", () => {
    renderWithContentEditorProviders(<ContentEditorTmFragmentList fragments={fragments} />);
    expect(screen.getByText("la facture")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
