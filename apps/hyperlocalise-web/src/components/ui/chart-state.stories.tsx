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

import { Button } from "./button";
import { ChartEmpty, ChartLoadError, ChartSkeleton } from "./chart-state";

const meta = {
  title: "UI/ChartState",
  component: ChartEmpty,
  subcomponents: { ChartLoadError, ChartSkeleton },
  tags: ["autodocs"],
  args: { title: "No words finished in these dates" },
  argTypes: {
    title: { control: "text" },
    description: { control: "text" },
    action: { control: false },
  },
} satisfies Meta<typeof ChartEmpty>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All three states are as high as a chart, so nothing moves when the numbers arrive. */
export const Default: Story = {};

/** When other dates have something, offer them. */
export const WithAction: Story = {
  args: {
    action: (
      <Button type="button" variant="outline" size="sm">
        Show last 28 days
      </Button>
    ),
  },
};

/** When there is nothing yet, say when there will be. */
export const NothingYet: Story = {
  args: {
    title: "No monthly searches yet",
    description: "They show here once this keyword has two months of history.",
  },
};

/** `ChartLoadError` says what didn't load, with a way to try again. */
export const Failed: Story = {
  render: () => <ChartLoadError title="Couldn't load the chart." onRetry={() => undefined} />,
};

/** `ChartSkeleton` while the numbers load. */
export const Loading: Story = { render: () => <ChartSkeleton /> };
