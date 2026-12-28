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

import { TaskPricingDialog } from "./task-pricing-dialog";

const meta = {
  title: "Packages/Reports/Pricing work/Task Pricing Dialog",
  component: TaskPricingDialog,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    pricing: {
      step: "review",
      rateCardName: null,
      pricedAt: null,
      estimatedMinutes: null,
      overrideUsd: null,
      locked: false,
    },
    rateCardNames: ["Standard 2026"],
    onSave: () => Promise.resolve(),
    onSaved: () => undefined,
    onClose: () => undefined,
  },
} satisfies Meta<typeof TaskPricingDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Prices one step of a task. */
export const Default: Story = {};

/** Its rate card is fixed once work has started. */
export const Locked: Story = {
  args: {
    pricing: {
      step: "translation",
      rateCardName: "Standard 2026",
      pricedAt: "2026-10-14T09:00:00.000Z",
      estimatedMinutes: 240,
      overrideUsd: "120.00",
      locked: true,
    },
  },
};
