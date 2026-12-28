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

import type { ComponentProps } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorDeleteCommentsDialog } from "./content-editor-delete-comments-dialog";

function renderDialog(
  props: Partial<ComponentProps<typeof ContentEditorDeleteCommentsDialog>> = {},
) {
  const onDelete = vi.fn().mockResolvedValue(undefined);
  const onOpenChange = vi.fn();
  render(
    <ContentEditorTestProviders>
      <ContentEditorDeleteCommentsDialog
        open
        onOpenChange={onOpenChange}
        stringCount={3}
        language="German"
        onDelete={onDelete}
        {...props}
      />
    </ContentEditorTestProviders>,
  );
  return { user: userEvent.setup(), onDelete, onOpenChange };
}

const confirm = () => screen.getByRole("button", { name: "Delete comments" });

describe("ContentEditorDeleteCommentsDialog", () => {
  it("deletes only resolved threads unless people choose all comments", async () => {
    const { user, onDelete, onOpenChange } = renderDialog();
    expect(
      screen.getByRole("heading", { name: "Delete comments on 3 strings?" }),
    ).toBeInTheDocument();
    await user.click(confirm());
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(true, expect.any(Function)));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("deletes open threads too when people choose all comments", async () => {
    const { user, onDelete } = renderDialog();
    await user.click(screen.getByRole("radio", { name: "All comments" }));
    await user.click(confirm());
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(false, expect.any(Function)));
  });

  it("stays open and says why when deleting fails", async () => {
    const { user, onOpenChange } = renderDialog({
      onDelete: vi.fn().mockRejectedValue(new Error("The connection was lost.")),
    });
    await user.click(confirm());
    expect(await screen.findByText("The connection was lost.")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(confirm()).toBeEnabled();
  });
});
