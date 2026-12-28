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
import { expect } from "storybook/test";

import { Button } from "@/components/ui/button";

import { HyperlabEmptyState } from "./empty-state";

const meta = {
  title: "Packages/Hyperlab/Showing pages/HyperlabEmptyState",
  component: HyperlabEmptyState,
  tags: ["autodocs"],
  args: {
    scene: "question",
    title: "No experiments yet",
    description: "Create a test, choose who sees it, then turn it on when you are ready.",
    action: <Button>New experiment</Button>,
  },
} satisfies Meta<typeof HyperlabEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "New experiment" })).toBeEnabled();
  },
};

/** Filters hide everything, so there is no picture. */
export const NothingMatches: Story = {
  args: {
    scene: undefined,
    title: "No experiments match",
    description: "Try another status or project.",
    action: undefined,
  },
};
