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
import { expect, fn, userEvent } from "storybook/test";

import { BranchNotFound } from "./branch-not-found";

const meta = {
  title: "Packages/Projects/Managing branches/Branch Not Found",
  component: BranchNotFound,
  parameters: { layout: "padded" },
  args: { branch: "feature-checkout", defaultBranch: "main", onViewDefaultBranch: fn() },
} satisfies Meta<typeof BranchNotFound>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "View main" }));
    await expect(args.onViewDefaultBranch).toHaveBeenCalled();
  },
};

/** Branch names have no spaces to wrap at. */
export const WorstCase: Story = {
  args: {
    branch: "l10n/HL-2435/update-translations-from-crowdin-for-the-2026-winter-release-candidate-3",
  },
};
