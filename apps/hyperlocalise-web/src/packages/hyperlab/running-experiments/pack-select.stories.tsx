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
import { expect, fn, screen } from "storybook/test";

import { HyperlabPackSelect } from "./pack-select";
import { storyDistributions } from "./running-experiments.fixture";

const meta = {
  title: "Packages/Hyperlab/Running experiments/PackSelect",
  component: HyperlabPackSelect,
  tags: ["autodocs"],
  args: {
    id: "pack",
    distributions: storyDistributions,
    value: "distribution-1",
    onChange: fn(),
  },
} satisfies Meta<typeof HyperlabPackSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: /Checkout trial strings/ }));
    await expect(args.onChange).toHaveBeenCalledWith("distribution-2");
  },
};

/** The workspace has no string distribution yet. */
export const NoDistributions: Story = { args: { distributions: [], value: "" } };
