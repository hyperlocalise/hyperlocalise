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

import { AvailabilityBadge } from "./availability-badge";

const meta = {
  title: "Packages/Workspace/Sharing availability/AvailabilityBadge",
  component: AvailabilityBadge,
  tags: ["autodocs"],
  args: {
    periods: [{ kind: "away", startsOn: "2026-12-28", endsOn: "2027-01-02", isNow: true }],
  },
} satisfies Meta<typeof AvailabilityBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Away: Story = {};

/** Shown from two weeks before. */
export const AwaySoon: Story = {
  args: {
    periods: [{ kind: "away", startsOn: "2026-12-28", endsOn: "2027-01-02", isNow: false }],
  },
};

export const HasTime: Story = {
  args: {
    periods: [{ kind: "has_time", startsOn: "2026-12-28", endsOn: "2027-01-02", isNow: true }],
  },
};

/** Being away matters more than having time, also when it starts later. */
export const Both: Story = {
  args: {
    periods: [
      { kind: "has_time", startsOn: "2026-12-26", endsOn: "2026-12-27", isNow: true },
      { kind: "away", startsOn: "2026-12-28", endsOn: "2027-01-02", isNow: false },
    ],
  },
};
