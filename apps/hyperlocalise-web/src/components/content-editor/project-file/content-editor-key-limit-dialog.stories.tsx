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
import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ContentEditorKeyLimitDialog } from "./content-editor-key-limit-dialog";

const meta = {
  title: "CAT/Key Limit Dialog",
  component: ContentEditorKeyLimitDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    stringCount: 12,
    sharedLimit: null,
    canRemove: false,
    onSave: fn<ComponentProps<typeof ContentEditorKeyLimitDialog>["onSave"]>(async () => {}),
  },
} satisfies Meta<typeof ContentEditorKeyLimitDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function findDialog() {
  return within(await within(document.body).findByRole("dialog"));
}

/** None of the strings has a limit yet. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await findDialog();
    const save = dialog.getByRole("button", { name: "Set limit" });
    await userEvent.click(save);
    await expect(args.onSave).not.toHaveBeenCalled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Most characters" }), "24");
    await userEvent.click(save);
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(24, expect.any(Function)));
  },
};

/** All of the strings have the same limit, so the dialog starts with it. */
export const SharedLimit: Story = { args: { sharedLimit: 80, canRemove: true } };

/** Their limits differ. An empty field removes them. */
export const DifferentLimits: Story = {
  args: { canRemove: true, stringCount: 1284 },
  play: async () => {
    const dialog = await findDialog();
    await expect(dialog.getByRole("button", { name: "Remove limit" })).toBeEnabled();
  },
};

export const InvalidLimit: Story = {
  play: async () => {
    const dialog = await findDialog();
    await userEvent.type(dialog.getByRole("textbox", { name: "Most characters" }), "0");
    await userEvent.click(dialog.getByRole("button", { name: "Set limit" }));
    await waitFor(() =>
      expect(dialog.getByText("Enter a whole number from 1 to 100,000.")).toBeVisible(),
    );
  },
};

export const SaveFails: Story = {
  args: {
    stringCount: 1284,
    onSave: fn(async (_limit, onProgress) => {
      onProgress(400, 1284);
      throw new Error("The connection was lost after 400 strings.");
    }),
  },
  play: async () => {
    const dialog = await findDialog();
    const field = dialog.getByRole("textbox", { name: "Most characters" });
    await userEvent.type(field, "24");
    await userEvent.click(dialog.getByRole("button", { name: "Set limit" }));
    await waitFor(() =>
      expect(dialog.getByText("Couldn't save the character limit")).toBeVisible(),
    );
    await expect(field).toHaveValue("24");
  },
};
