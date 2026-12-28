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

import { ContentEditorDeleteCommentsDialog } from "./content-editor-delete-comments-dialog";

const meta = {
  title: "CAT/Delete Comments Dialog",
  component: ContentEditorDeleteCommentsDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    stringCount: 12,
    language: "German (Germany)",
    onDelete: fn<ComponentProps<typeof ContentEditorDeleteCommentsDialog>["onDelete"]>(
      async () => {},
    ),
  },
} satisfies Meta<typeof ContentEditorDeleteCommentsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function findDialog() {
  return within(await within(document.body).findByRole("alertdialog"));
}

/** It starts with resolved threads, so open ones go only when people choose that. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await findDialog();
    await expect(dialog.getByRole("radio", { name: "Resolved threads" })).toBeChecked();
    await userEvent.click(dialog.getByRole("radio", { name: "All comments" }));
    await userEvent.click(dialog.getByRole("button", { name: "Delete comments" }));
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(false, expect.any(Function)));
  },
};

/** Many strings are sent in parts. */
export const Deleting: Story = {
  args: {
    stringCount: 1284,
    onDelete: fn((_onlyResolved, onProgress) => {
      onProgress(400, 1284);
      return new Promise<void>(() => {});
    }),
  },
  play: async () => {
    const dialog = await findDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Delete comments" }));
    await waitFor(() => expect(dialog.getByText("Deleting comments")).toBeVisible());
  },
};

export const DeleteFails: Story = {
  args: {
    onDelete: fn(async () => {
      throw new Error("The connection was lost.");
    }),
  },
  play: async () => {
    const dialog = await findDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Delete comments" }));
    await waitFor(() => expect(dialog.getByText("Couldn't delete the comments")).toBeVisible());
  },
};
