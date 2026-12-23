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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import {
  ContentEditorKeyContextEditor,
  KEY_CONTEXT_MAX_LENGTH,
} from "./content-editor-key-context-editor";
import {
  ContentEditorKeyDetailsEditingContext,
  type ContentEditorKeyDetailsEditing,
} from "./content-editor-key-details";

function editing(overrides: Partial<ContentEditorKeyDetailsEditing> = {}) {
  return {
    isSaving: false,
    canEditSegment: () => true,
    onSetTags: vi.fn().mockResolvedValue(undefined),
    onSetDesignUrl: vi.fn().mockResolvedValue(undefined),
    onSetContext: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } satisfies ContentEditorKeyDetailsEditing;
}

function renderEditor(context: string | undefined, value: ContentEditorKeyDetailsEditing | null) {
  return render(
    <ContentEditorTestProviders>
      <ContentEditorKeyDetailsEditingContext.Provider value={value}>
        <ContentEditorKeyContextEditor segmentId="key-1" context={context} title="Context">
          <p>{context ?? "No note"}</p>
        </ContentEditorKeyContextEditor>
      </ContentEditorKeyDetailsEditingContext.Provider>
    </ContentEditorTestProviders>,
  );
}

describe("ContentEditorKeyContextEditor", () => {
  it("only shows the note to people who can't edit the string's details", () => {
    renderEditor("Checkout button", null);

    expect(screen.getByText("Checkout button")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit context" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add context" })).not.toBeInTheDocument();
  });

  it("hides the controls for a string the editor can't change", () => {
    renderEditor("Checkout button", editing({ canEditSegment: () => false }));

    expect(screen.queryByRole("button", { name: "Edit context" })).not.toBeInTheDocument();
  });

  it("writes a new note, trimmed", async () => {
    const user = userEvent.setup();
    const edit = editing();
    renderEditor(undefined, edit);

    await user.click(screen.getByRole("button", { name: "Add context" }));
    await user.type(
      screen.getByRole("textbox", { name: "Context for translators" }),
      "  Button on the checkout page  ",
    );
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(edit.onSetContext).toHaveBeenCalledWith({
      segmentId: "key-1",
      context: "Button on the checkout page",
    });
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Context for translators" })).toBeNull(),
    );
  });

  it("saves with Ctrl+Enter and closes with Escape without saving", async () => {
    const user = userEvent.setup();
    const edit = editing();
    renderEditor("Old note", edit);

    await user.click(screen.getByRole("button", { name: "Edit context" }));
    const field = screen.getByRole("textbox", { name: "Context for translators" });
    expect(field).toHaveValue("Old note");
    await user.keyboard("{Escape}");
    expect(edit.onSetContext).not.toHaveBeenCalled();
    expect(screen.getByText("Old note")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit context" }));
    const reopened = screen.getByRole("textbox", { name: "Context for translators" });
    await user.clear(reopened);
    await user.type(reopened, "New note");
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(edit.onSetContext).toHaveBeenCalledWith({ segmentId: "key-1", context: "New note" });
  });

  it("clears the note with Remove context, and when the field is emptied", async () => {
    const user = userEvent.setup();
    const edit = editing();
    renderEditor("Old note", edit);

    await user.click(screen.getByRole("button", { name: "Remove context" }));
    expect(edit.onSetContext).toHaveBeenLastCalledWith({ segmentId: "key-1", context: null });

    await user.click(screen.getByRole("button", { name: "Edit context" }));
    await user.clear(screen.getByRole("textbox", { name: "Context for translators" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(edit.onSetContext).toHaveBeenLastCalledWith({ segmentId: "key-1", context: null });
  });

  it("refuses a note over the limit", async () => {
    const user = userEvent.setup();
    const edit = editing();
    renderEditor(undefined, edit);

    await user.click(screen.getByRole("button", { name: "Add context" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Context for translators" }), {
      target: { value: "a".repeat(KEY_CONTEXT_MAX_LENGTH + 1) },
    });

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText("4,001 / 4,000")).toBeInTheDocument();
    expect(edit.onSetContext).not.toHaveBeenCalled();
  });

  it("keeps the field open and shows the server's error when saving fails", async () => {
    const user = userEvent.setup();
    const edit = editing({
      onSetContext: vi.fn().mockRejectedValue(new Error("Context is too long")),
    });
    renderEditor(undefined, edit);

    await user.click(screen.getByRole("button", { name: "Add context" }));
    await user.type(screen.getByRole("textbox", { name: "Context for translators" }), "Note");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Context is too long");
    expect(screen.getByRole("textbox", { name: "Context for translators" })).toHaveValue("Note");
  });
});
