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
import { expect, fn, screen, userEvent } from "storybook/test";

import { Button } from "@/components/ui/button";

import { DistributionList } from "./distribution-list";
import { distributionsFixture } from "./distribution.fixture";
import { ReleasesLoadingRows } from "./releases-states";

const meta = {
  title: "Packages/Releases/Browsing distributions/List",
  component: DistributionList,
  args: {
    distributions: distributionsFixture,
    canManage: true,
    renderMark: () => null,
    views: null,
    createAction: (
      <Button size="sm" variant="outline">
        New distribution
      </Button>
    ),
    distributionLink: ({ id }) => <a href={`#${id}`} />,
    onCopyUrl: fn(),
    onOpenSettings: fn(),
    onReview: fn(),
  },
} satisfies Meta<typeof DistributionList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("link", { name: "Website production" })).toHaveAttribute(
      "href",
      "#dist_1",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Actions for Website production" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Settings" }));
    await expect(args.onOpenSettings).toHaveBeenCalledWith(args.distributions[0]);
  },
};

export const NoMatches: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("searchbox"), "nothing has this name");
    await expect(
      await canvas.findByText("No distributions match “nothing has this name”"),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole("button", { name: "Clear search" }).at(-1)!);
    await expect(canvas.getByRole("link", { name: "Website production" })).toBeInTheDocument();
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

/** The line with the views stays while the list is on its way. */
export const Loading: Story = {
  args: { distributions: [], instead: <ReleasesLoadingRows /> },
};

export const ReadOnly: Story = { args: { canManage: false } };
