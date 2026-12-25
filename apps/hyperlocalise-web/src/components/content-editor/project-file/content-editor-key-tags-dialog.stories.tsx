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

import { ContentEditorKeyTagsDialog } from "./content-editor-key-tags-dialog";

const meta = {
  title: "CAT/Key Tags Dialog",
  component: ContentEditorKeyTagsDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    stringCount: 1284,
    onSave: fn<ComponentProps<typeof ContentEditorKeyTagsDialog>["onSave"]>(async () => {}),
  },
} satisfies Meta<typeof ContentEditorKeyTagsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function typeTags(add: string, remove?: string) {
  const dialog = within(await within(document.body).findByRole("dialog"));
  await userEvent.type(dialog.getByRole("textbox", { name: "Add tags" }), add);
  if (remove) await userEvent.type(dialog.getByRole("textbox", { name: "Remove tags" }), remove);
  return dialog;
}

export const Default: Story = {
  play: async () => {
    await typeTags("release-7, checkout legal-review-2027-northwind-industries", "old-checkout");
  },
};

export const InvalidTag: Story = {
  play: async () => {
    const dialog = await typeTags("bad!tag, checkout");
    await userEvent.click(dialog.getByRole("button", { name: "Save tags" }));
    await waitFor(() =>
      expect(dialog.getByText(/A tag is up to 64 letters.*no spaces/)).toBeVisible(),
    );
  },
};

export const SaveFails: Story = {
  args: {
    onSave: fn(async (_input, onProgress) => {
      onProgress(400, 1284);
      throw new Error("The connection was lost after 400 strings.");
    }),
  },
  play: async () => {
    const dialog = await typeTags("checkout");
    await userEvent.click(dialog.getByRole("button", { name: "Save tags" }));
    await waitFor(() => expect(dialog.getByText("Couldn't save the tags")).toBeVisible());
    await expect(dialog.getByRole("textbox", { name: "Add tags" })).toHaveValue("checkout");
  },
};
