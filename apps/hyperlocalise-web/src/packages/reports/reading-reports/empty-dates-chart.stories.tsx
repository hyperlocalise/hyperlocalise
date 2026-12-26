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

import { EmptyDatesChart } from "./empty-dates-chart";

const meta = {
  title: "Packages/Reports/Reading reports/Empty Dates Chart",
  component: EmptyDatesChart,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    title: "No words finished in these dates",
    range: "7",
    onChange: () => undefined,
  },
} satisfies Meta<typeof EmptyDatesChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Other dates may have something, so it offers the usual ones. */
export const Default: Story = {};

/** The dates are already the usual ones, so there is nothing to offer. */
export const UsualDates: Story = { args: { range: "28" } };
