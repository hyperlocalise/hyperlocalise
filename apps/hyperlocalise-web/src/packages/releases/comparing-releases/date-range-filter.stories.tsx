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
import { fn } from "storybook/test";

import { EMPTY_DATE_RANGE } from "./date-range";
import { DateRangeFilter } from "./date-range-filter";

const meta = {
  title: "Packages/Releases/Comparing releases/Date range filter",
  component: DateRangeFilter,
  args: { value: EMPTY_DATE_RANGE, onChange: fn() },
} satisfies Meta<typeof DateRangeFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Chosen: Story = { args: { value: { from: "2026-11-01", to: "2026-11-24" } } };
