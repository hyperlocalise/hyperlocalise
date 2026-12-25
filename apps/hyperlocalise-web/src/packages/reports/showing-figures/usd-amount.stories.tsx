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

import { UsdAmount } from "./usd-amount";

const meta = {
  title: "Packages/Reports/Showing figures/USD amount",
  component: UsdAmount,
  args: { value: "1234.50000000" },
} satisfies Meta<typeof UsdAmount>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Nothing was priced. An amount of zero reads as $0.00. */
export const None: Story = { args: { value: null } };
