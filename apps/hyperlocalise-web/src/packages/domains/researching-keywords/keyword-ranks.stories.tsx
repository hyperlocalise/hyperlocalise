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

import { KeywordRanks } from "./keyword-ranks";
import { storyRanks } from "./researching-keywords.fixture";

const meta = {
  title: "Packages/Domains/Researching keywords/Keyword ranks",
  component: KeywordRanks,
  tags: ["autodocs"],
  args: { ranks: storyRanks, onAdd: fn(async () => {}), onRefresh: fn(async () => {}) },
} satisfies Meta<typeof KeywordRanks>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Refresh ranks" }));
    await expect(args.onRefresh).toHaveBeenCalledOnce();
    await expect(await canvas.findByText("Updated")).toBeInTheDocument();
  },
};

/** The positions from before stay when new ones can't be fetched. */
export const RefreshFailed: Story = {
  args: { onRefresh: fn(() => Promise.reject(new Error("Try again in an hour."))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Refresh ranks" }));
    await expect(await canvas.findByText("Try again in an hour.")).toBeInTheDocument();
  },
};

export const Empty: Story = { args: { ranks: [] } };
