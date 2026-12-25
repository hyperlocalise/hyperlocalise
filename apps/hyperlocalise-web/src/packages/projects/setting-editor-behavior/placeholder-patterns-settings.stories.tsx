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

import { PlaceholderPatternsSettings } from "./placeholder-patterns-settings";

const meta = {
  title: "Packages/Projects/Setting editor behavior/Placeholder patterns",
  component: PlaceholderPatternsSettings,
  args: {
    patterns: ["%\\w+%", "\\[\\[[a-z_]+\\]\\]"],
    loadError: null,
    canManage: true,
    onRetry: fn(),
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof PlaceholderPatternsSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Saved: Story = {
  args: { patterns: [] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getAllByRole("textbox")[0]!, "%name%");
    await userEvent.click(canvas.getByRole("button", { name: /^Save/ }));
    await expect(args.onSave).toHaveBeenCalledWith(["%name%"]);
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { patterns: undefined } };

export const LoadFailed: Story = {
  args: { patterns: undefined, loadError: "Couldn't load the placeholder patterns" },
};
