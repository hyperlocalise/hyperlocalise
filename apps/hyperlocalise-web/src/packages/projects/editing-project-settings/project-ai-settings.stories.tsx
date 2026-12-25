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

import { ProjectAiSettings } from "./project-ai-settings";

const meta = {
  title: "Packages/Projects/Editing project settings/AI",
  component: ProjectAiSettings,
  args: {
    ai: { isOff: false, offAbove: null },
    isError: false,
    canManage: true,
    onChange: fn(async () => {}),
  },
} satisfies Meta<typeof ProjectAiSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("switch"));
    await expect(args.onChange).toHaveBeenCalledWith(true);
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
  },
};

export const OffForTheWorkspace: Story = {
  args: { ai: { isOff: false, offAbove: "workspace" } },
};

export const LoadFailed: Story = { args: { ai: undefined, isError: true } };
