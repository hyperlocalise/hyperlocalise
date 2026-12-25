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

import { EMPTY_HISTORY_FILTERS, FIRST_HISTORY_PAGE } from "./release-comparisons";
import { historyFixture, releaseFixture } from "./release-comparisons.fixture";
import { ReleaseHistory, ReleaseName } from "./release-history";

const meta = {
  title: "Packages/Releases/Comparing releases/History",
  component: ReleaseHistory,
  args: {
    page: historyFixture,
    isRefreshing: false,
    position: FIRST_HISTORY_PAGE,
    onPositionChange: fn(),
    onOpenRelease: fn(),
  },
} satisfies Meta<typeof ReleaseHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("24 releases")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await expect(args.onPositionChange).toHaveBeenCalledWith({
      filters: EMPTY_HISTORY_FILTERS,
      cursors: [5],
    });
    await userEvent.click(canvas.getAllByRole("button", { name: /^View changes/ })[0]!);
    await expect(args.onOpenRelease).toHaveBeenCalledWith("release_24");
  },
};

export const FirstUse: Story = {
  args: { page: { releases: [], total: 0, nextCursor: null, publishers: [] } },
};

export const NoMatches: Story = {
  args: {
    page: { ...historyFixture, releases: [], total: 0, nextCursor: null },
    position: { filters: { ...EMPTY_HISTORY_FILTERS, publishedBy: "user_1" }, cursors: [] },
  },
};

export const Names: Story = {
  render: () => (
    <Rows spacing="1u">
      <ReleaseName release={releaseFixture(24)} />
      <ReleaseName release={releaseFixture(23)} />
      <ReleaseName release={releaseFixture(22, { status: "failed" })} />
    </Rows>
  ),
};
