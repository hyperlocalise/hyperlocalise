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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { HyperlabCreateFlagDialog } from "./create-flag-dialog";

const meta = {
  title: "Packages/Hyperlab/Editing flags/HyperlabCreateFlagDialog",
  component: HyperlabCreateFlagDialog,
  tags: ["autodocs"],
  args: { onCreate: fn(async () => {}) },
} satisfies Meta<typeof HyperlabCreateFlagDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "New flag" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Flag key" }), "checkout-cta");
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(expect.objectContaining({ key: "checkout-cta" })),
    );
  },
};
