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

import { ContentEditorKeyLimitDialog } from "./content-editor-key-limit-dialog";

function renderDialog(props: Partial<ComponentProps<typeof ContentEditorKeyLimitDialog>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onOpenChange = vi.fn();
  render(
    <ContentEditorTestProviders>
      <ContentEditorKeyLimitDialog
        open
        onOpenChange={onOpenChange}
        stringCount={3}
        sharedLimit={null}
        canRemove={false}
        onSave={onSave}
        {...props}
      />
    </ContentEditorTestProviders>,
  );
  return { user: userEvent.setup(), onSave, onOpenChange };
}

const field = () => screen.getByRole("textbox", { name: "Most characters" });

describe("ContentEditorKeyLimitDialog", () => {
  it("sets one limit on all the strings", async () => {
    const { user, onSave, onOpenChange } = renderDialog();
    expect(
      screen.getByRole("heading", { name: "Character limit for 3 strings" }),
    ).toBeInTheDocument();
    // Nothing to set, and none of the strings has a limit to remove.
    await user.click(screen.getByRole("button", { name: "Set limit" }));
    expect(screen.getByText("Enter how many characters the text may have.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    await user.type(field(), "24");
    await user.click(screen.getByRole("button", { name: "Set limit" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(24, expect.any(Function)));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("starts with the limit the strings share, and removes it when the field is emptied", async () => {
    const { user, onSave } = renderDialog({ sharedLimit: 80, canRemove: true });
    expect(field()).toHaveValue("80");

    await user.clear(field());
    await user.click(screen.getByRole("button", { name: "Remove limit" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null, expect.any(Function)));
  });

  it.each(["0", "12.5", "100001", "ten"])("refuses %s and keeps the dialog open", async (typed) => {
    const { user, onSave, onOpenChange } = renderDialog({ canRemove: true });
    await user.type(field(), typed);
    await user.click(screen.getByRole("button", { name: "Set limit" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 100,000.");
    expect(onSave).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
