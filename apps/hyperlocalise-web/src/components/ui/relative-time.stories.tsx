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

import { Rows } from "./layout/rows";
import { RelativeTime } from "./relative-time";

const NOW = Date.parse("2026-06-10T12:00:00Z");
const MOMENTS = [
  "2026-06-10T11:59:30Z",
  "2026-06-10T11:48:00Z",
  "2026-06-10T04:00:00Z",
  "2026-06-07T12:00:00Z",
  "2026-05-20T12:00:00Z",
  "2025-11-02T12:00:00Z",
];

const meta = {
  title: "UI/RelativeTime",
  component: RelativeTime,
  args: { value: MOMENTS[2], now: NOW },
} satisfies Meta<typeof RelativeTime>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Hover a time to see its full date. After a month it is a date. */
export const Long: Story = {
  render: () => (
    <Rows spacing="1u">
      {MOMENTS.map((value) => (
        <span key={value}>
          <RelativeTime value={value} now={NOW} />
        </span>
      ))}
    </Rows>
  ),
};

/** For narrow columns. */
export const Compact: Story = {
  render: () => (
    <Rows spacing="1u">
      {MOMENTS.map((value) => (
        <span key={value}>
          <RelativeTime value={value} format="compact" now={NOW} />
        </span>
      ))}
    </Rows>
  ),
};

/** Due dates keep counting after a month. */
export const DueDates: Story = {
  render: () => (
    <Rows spacing="1u">
      {["2026-06-12T12:00:00Z", "2026-08-10T12:00:00Z", "2027-07-01T12:00:00Z"].map((value) => (
        <span key={value}>
          <RelativeTime value={value} distant="relative" now={NOW} />
        </span>
      ))}
    </Rows>
  ),
};

export const NoTime: Story = { args: { value: null } };
