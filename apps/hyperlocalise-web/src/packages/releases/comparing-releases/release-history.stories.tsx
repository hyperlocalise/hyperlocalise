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
import { expect, fn, userEvent } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";

import { EMPTY_HISTORY_FILTERS } from "./release-comparisons";
import { historyFixture, releaseFixture } from "./release-comparisons.fixture";
import { ReleaseHistory, ReleaseStatusBadge } from "./release-history";

const meta = {
  title: "Packages/Releases/Comparing releases/History",
  component: ReleaseHistory,
  args: {
    history: historyFixture,
    isRefreshing: false,
    filters: EMPTY_HISTORY_FILTERS,
    onFiltersChange: fn(),
    onShowMore: fn(),
    onOpenRelease: fn(),
  },
} satisfies Meta<typeof ReleaseHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Show \d+ more$/ }));
    await expect(args.onShowMore).toHaveBeenCalled();
    await userEvent.click(canvas.getAllByRole("button", { name: /^View changes/ })[0]!);
    await expect(args.onOpenRelease).toHaveBeenCalledWith("release_24");
  },
};

export const FirstUse: Story = {
  args: { history: { releases: [], total: 0, publishers: [] }, onShowMore: undefined },
};

export const NoMatches: Story = {
  args: {
    history: { ...historyFixture, releases: [], total: 0 },
    filters: { ...EMPTY_HISTORY_FILTERS, publishedBy: "user_1" },
    onShowMore: undefined,
  },
};

export const Statuses: Story = {
  render: () => (
    <Rows spacing="1u">
      <ReleaseStatusBadge release={releaseFixture(24)} />
      <ReleaseStatusBadge release={releaseFixture(23)} />
      <ReleaseStatusBadge release={releaseFixture(22, { status: "failed" })} />
    </Rows>
  ),
};
