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

import { sampleAiCost } from "@/components/ui/ai-cost.fixture";

import { SmallAiActionLabel } from "./small-ai-action-label";

const meta = {
  title: "Packages/AI/Pricing small actions/Small AI Action Label",
  component: SmallAiActionLabel,
  tags: ["autodocs"],
  args: { cost: sampleAiCost(0.004), children: "Suggest with AI" },
} satisfies Meta<typeof SmallAiActionLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Uses under $0.01 of AI credit")).toBeVisible();
  },
};

/** The item is off, and this says why. */
export const NoCreditLeft: Story = { args: { cost: sampleAiCost(0.004, 0) } };
