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

import { UseWinningPrompt } from "./use-winning-prompt";

const winner = {
  changes: { styleGuide: "Address the reader informally.", examples: true },
  language: "German",
  onUse: fn(async () => {}),
  settingsLink: <a href="#settings" />,
};

const meta = {
  title: "Packages/AI/Comparing versions/UseWinningPrompt",
  component: UseWinningPrompt,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { emphasis: true, winner },
} satisfies Meta<typeof UseWinningPrompt>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText(/new instructions, for German only/)).toBeInTheDocument();
    await expect(canvas.getByText(/up to 3 similar approved translations/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Use this prompt" }));
    await expect(winner.onUse).toHaveBeenCalledOnce();
  },
};

/** The version without examples won. */
export const ExamplesOff: Story = {
  args: { winner: { ...winner, changes: { examples: false } } },
};

export const InUse: Story = {
  args: { winner: { ...winner, changes: {} } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(/use this prompt/);
    await expect(canvas.getByRole("link", { name: "Open project settings" })).toBeInTheDocument();
  },
};

/** An eval by API, or an older one, can replace our own prompt. */
export const CannotBeUsed: Story = {
  args: { winner: { ...winner, changes: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/file translation can't do/)).toBeInTheDocument();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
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
    await userEvent.click(canvas.getByRole("button", { name: "Use this prompt" }));
    await expect(await canvas.findByText("Couldn't change the project")).toBeInTheDocument();
  },
};
