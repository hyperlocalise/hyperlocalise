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

import { DefaultJobTemplateSelect } from "./default-job-template-select";

const meta = {
  title: "Packages/Projects/Editing projects/Default job template",
  component: DefaultJobTemplateSelect,
  args: {
    value: "review",
    options: [
      { id: "review", name: "Two-step review with legal sign-off" },
      { id: "quick", name: "Quick fix" },
    ],
    onChange: fn(),
  },
} satisfies Meta<typeof DefaultJobTemplateSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Quick fix" }));
    await expect(args.onChange).toHaveBeenCalledWith("quick");
  },
};

/** The saved template was archived or deleted since. It stays until people choose another. */
export const Unavailable: Story = { args: { value: "gone" } };
