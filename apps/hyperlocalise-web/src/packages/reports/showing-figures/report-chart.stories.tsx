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

import { Rows } from "@/components/ui/layout/rows";

import { ChartLegend, StackedBarChart } from "./report-chart";

const config = {
  web: { label: "Web app", color: "var(--chart-1)" },
  help: { label: "Help centre", color: "var(--chart-2)" },
};

const meta = {
  title: "Packages/Reports/Showing figures/Stacked Bar Chart",
  component: StackedBarChart,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    config,
    rows: [
      { label: "Oct 12", web: 420, help: 180 },
      { label: "Oct 13", web: 310, help: 260 },
      { label: "Oct 14", web: 560, help: 0 },
    ],
    summary: "Words finished per day in two projects",
    formatValue: (value) => `${value} words`,
  },
} satisfies Meta<typeof StackedBarChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A bar per day, split by project. */
export const ByProject: Story = {};

/** With the legend that names its colors. */
export const WithLegend: Story = {
  render: (args) => (
    <Rows spacing="2u">
      <StackedBarChart {...args} />
      <ChartLegend config={config} />
    </Rows>
  ),
};
