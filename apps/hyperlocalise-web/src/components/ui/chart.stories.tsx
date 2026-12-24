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
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "./chart";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { Title } from "./typography";

const chartData = [
  { locale: "FR", strings: 186, reviewed: 120 },
  { locale: "DE", strings: 144, reviewed: 98 },
  { locale: "JA", strings: 122, reviewed: 41 },
];

const chartConfig = {
  strings: {
    label: "Strings",
    color: "var(--primary)",
  },
} satisfies ChartConfig;

const meta = {
  title: "UI/Chart",
  component: ChartContainer,
  subcomponents: { ChartTooltipContent, ChartLegendContent },
  tags: ["autodocs"],
  argTypes: {
    children: { control: false },
    config: { control: false },
    initialDimension: { control: false },
  },
} satisfies Meta<typeof ChartContainer>;

export default meta;
type Story = StoryObj;

/** `config` gives each series a name and a color, which the chart reads as `--color-strings`. */
export const Default: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="1.5u">
        <Title tagName="h3" typographyRole="card-title">
          Strings by locale
        </Title>
        <ChartContainer config={chartConfig}>
          <BarChart accessibilityLayer data={chartData}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="locale" tickLine={false} axisLine={false} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="strings" fill="var(--color-strings)" radius={8} />
          </BarChart>
        </ChartContainer>
      </Rows>
    </Box>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText("Strings by locale")).toBeInTheDocument();
    const chart = canvasElement.querySelector('[data-slot="chart"]')!;
    await expect(chart.getBoundingClientRect().height).toBe(224);
  },
};

/** Add a legend when there is more than one series. */
export const WithLegend: Story = {
  render: () => (
    <Box maxWidth="form">
      <ChartContainer
        config={{ ...chartConfig, reviewed: { label: "Reviewed", color: "var(--success-solid)" } }}
      >
        <BarChart accessibilityLayer data={chartData}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="locale" tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="strings" fill="var(--color-strings)" radius={4} />
          <Bar dataKey="reviewed" fill="var(--color-reviewed)" radius={4} />
        </BarChart>
      </ChartContainer>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Reviewed")).toBeInTheDocument();
  },
};
