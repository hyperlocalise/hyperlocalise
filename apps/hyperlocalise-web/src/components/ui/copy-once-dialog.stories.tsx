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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { CopyOnceDialog } from "./copy-once-dialog";

const meta = {
  title: "UI/Copy Once Dialog",
  component: CopyOnceDialog,
  tags: ["autodocs"],
  args: {
    title: "API key created",
    description: "Scripts and apps use it to sign in to the Hyperlocalise API.",
    label: "Production CI for the storefront and the help center",
    value: "hl_example_4f7Qm2Zx9Lr1Vt8Bn3Kc6Wd0Ys5Hg7Jp2Ua4Ee",
    copyLabel: "Copy key",
    onClose: fn(),
  },
  argTypes: { children: { control: false }, dismissDescription: { control: "text" } },
} satisfies Meta<typeof CopyOnceDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** People who have not copied the value are asked before it is gone. */
export const NotCopied: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Done" }));
    const question = within(await screen.findByRole("alertdialog"));
    await expect(args.onClose).not.toHaveBeenCalled();
    await userEvent.click(question.getByRole("button", { name: "Close anyway" }));
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};
