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

import { AutomationCost } from "./automation-cost";
import { runsPerMonth } from "./runs-per-month";

const meta = {
  title: "Packages/Automations/Estimating costs/Automation Cost",
  component: AutomationCost,
  tags: ["autodocs"],
  args: {
    cost: sampleAiCost(0.38),
    runs: 10,
    runsPerMonth: runsPerMonth({ cadence: "daily" }),
  },
} satisfies Meta<typeof AutomationCost>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryDay: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "about $0.38" })).toBeVisible();
    await expect(canvas.getByRole("img", { name: "about $11.40" })).toBeVisible();
    await expect(canvas.getByText("Estimated from its last 10 runs")).toBeVisible();
  },
};

/** A month takes more than what is left, so what is left is amber. */
export const MoreThanIsLeft: Story = {
  args: { runsPerMonth: runsPerMonth({ cadence: "hourly" }) },
};

/** People start it themselves, so nobody can say what a month costs. */
export const StartedByPeople: Story = {
  args: { runsPerMonth: null, runs: 1 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/a run$/)).toBeVisible();
    await expect(canvas.getByText("Estimated from its last run")).toBeVisible();
  },
};

/** Translations are charged on their own, and are not part of the numbers. */
export const Translates: Story = { args: { translates: true } };

export const NeverRan: Story = {
  args: {
    cost: { state: "ready", costUsd: null, credit: { level: "left", enough: null, leftUsd: 14.3 } },
    runs: 0,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Cost isn’t known until it has run")).toBeVisible();
  },
};

/** It can't run until the credit renews. */
export const NoCreditLeft: Story = { args: { cost: sampleAiCost(0.38, 0) } };

/** People who can't see billing get no amounts. */
export const WithoutAmounts: Story = {
  args: { cost: { state: "ready", credit: { level: "left", enough: true } } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("AI credit")).toBeNull();
  },
};
