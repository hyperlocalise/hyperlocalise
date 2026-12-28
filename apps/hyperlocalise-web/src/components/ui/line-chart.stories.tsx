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

import { LineChart } from "./line-chart";
import { NumberSource } from "./estimate";
import { Rows } from "./layout/rows";

const SEARCHES = [
  8100, 7400, 9900, 9900, 12100, 14800, 13900, 12100, 14800, 18100, 22200, 27100,
].map((value, month) => {
  const date = new Date(Date.UTC(2026, month, 1));
  return {
    label: date.toLocaleDateString("en", { month: "short", timeZone: "UTC" }),
    title: date.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" }),
    value,
  };
});

const meta = {
  title: "UI/LineChart",
  component: LineChart,
  tags: ["autodocs"],
  args: {
    label: "Monthly searches, January to December 2026",
    name: "Searches",
    points: SEARCHES,
    estimated: false,
  },
  argTypes: { points: { control: false } },
} satisfies Meta<typeof LineChart>;

export default meta;
type Story = StoryObj<typeof LineChart>;

/** The pointer or the arrow keys move through the points. */
export const Default: Story = {};

/** Numbers that someone estimated carry the sign. Name who did below the chart. */
export const Estimated: Story = {
  args: { estimated: true },
  render: (args) => (
    <Rows spacing="1u">
      <LineChart {...args} />
      <NumberSource kind="estimated">Estimated by DataForSEO</NumberSource>
    </Rows>
  ),
};
