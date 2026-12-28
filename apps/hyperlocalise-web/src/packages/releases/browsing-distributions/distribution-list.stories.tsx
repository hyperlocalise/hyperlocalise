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

import { DistributionList } from "./distribution-list";
import { liveDistribution } from "./distribution.fixture";

const meta = {
  title: "Packages/Releases/Browsing distributions/List",
  component: DistributionList,
  args: {
    distributions: [
      liveDistribution,
      {
        ...liveDistribution,
        id: "dist_2",
        name: "Northwind mobile app, checkout and onboarding for returning customers",
        format: "android_xml",
        branchName: "feature/checkout-redesign-for-the-spring-campaign",
        destinationId: "dest_1",
        destinationName: "Northwind production bucket",
        latestRelease: null,
        manifestUrl: null,
        unreleasedChanges: [],
      },
      {
        ...liveDistribution,
        id: "dist_3",
        name: "iOS",
        format: "ios_strings",
        latestRelease: { ...liveDistribution.latestRelease!, status: "failed" },
        unreleasedChanges: [],
      },
      {
        ...liveDistribution,
        id: "dist_4",
        name: "Old website",
        manifestUrl: null,
        revokedAt: "2026-12-02T10:00:00.000Z",
      },
    ],
    canManage: true,
    renderMark: () => null,
    onOpen: fn(),
    onOpenSettings: fn(),
    onReview: fn(),
  },
} satisfies Meta<typeof DistributionList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Website production" }));
    await expect(args.onOpen).toHaveBeenCalledWith(args.distributions[0]);
  },
};

export const NoMatches: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("searchbox"), "nothing has this name");
    await expect(
      await canvas.findByText("No distributions match “nothing has this name”"),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole("button", { name: "Clear search" }).at(-1)!);
    await expect(canvas.getByRole("button", { name: "Website production" })).toBeInTheDocument();
  },
};

/** All of the list is sorted, not only the page that shows. */
export const SortedByName: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: /^Name/ })[0]!);
    const names = canvas.getAllByRole("rowheader").map((row) => row.textContent);
    await expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b, "en")));
  },
};

export const ReadOnly: Story = { args: { canManage: false } };
