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

import { UseWinningModel } from "./use-winning-model";

const winner = {
  status: "ready",
  company: "Anthropic",
  onUse: fn(async () => {}),
  settingsLink: <a href="#settings" />,
} as const;

const meta = {
  title: "Packages/AI/Comparing versions/UseWinningModel",
  component: UseWinningModel,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { model: "Claude Opus 4.8", locale: "de-DE", emphasis: true, winner },
} satisfies Meta<typeof UseWinningModel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const InUse: Story = { args: { winner: { ...winner, status: "inUse" } } };

export const NeedsKey: Story = {
  args: { winner: { ...winner, status: "needsKey" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/add your own Anthropic key first/)).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Add a key" })).toBeInTheDocument();
  },
};

export const NotSaved: Story = {
  args: {
    winner: {
      ...winner,
      onUse: fn(async () => {
        throw new Error("");
      }),
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Use this model" }));
    await expect(await canvas.findByText("Couldn't change the model")).toBeInTheDocument();
  },
};
