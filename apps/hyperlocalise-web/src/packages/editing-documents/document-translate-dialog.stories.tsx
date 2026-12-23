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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { DocumentTranslateDialog } from "./document-translate-dialog";

const meta = {
  title: "Packages/Editing documents/Document Translate Dialog",
  component: DocumentTranslateDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    counts: { untranslated: 4, all: 12 },
    onStart: fn(),
  },
} satisfies Meta<typeof DocumentTranslateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseWhatToTranslate: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.type(screen.getByRole("textbox"), "Use du, not Sie");
    await userEvent.click(screen.getByRole("button", { name: "Translate" }));
    await expect(args.onStart).toHaveBeenCalledWith("untranslated", "Use du, not Sie");
  },
};

/** Only the whole document can be translated again. */
export const EverythingTranslated: Story = {
  args: { counts: { untranslated: 0, all: 12 } },
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(screen.getAllByRole("radio")[0]).toBeDisabled();
  },
};
