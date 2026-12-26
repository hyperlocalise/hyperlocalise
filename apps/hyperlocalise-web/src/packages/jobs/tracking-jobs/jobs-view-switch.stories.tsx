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
import { expect, fn } from "storybook/test";

import { JobsViewSwitch } from "./jobs-view-switch";

const meta = {
  title: "Packages/Jobs/Tracking jobs/Jobs View Switch",
  component: JobsViewSwitch,
  tags: ["autodocs"],
  args: { view: "row", onViewChange: fn() },
} satisfies Meta<typeof JobsViewSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Board" }));
    await expect(args.onViewChange).toHaveBeenCalledWith("kanban");
  },
};

export const Board: Story = { args: { view: "kanban" } };
