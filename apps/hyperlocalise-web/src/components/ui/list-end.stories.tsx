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
import { expect, fn } from "storybook/test";

import { ListEnd, useShownRows } from "./list-end";

const meta = {
  title: "UI/ListEnd",
  component: ListEnd,
  args: { things: "jobs", shown: 50, total: 128, onShowMore: fn() },
} satisfies Meta<typeof ListEnd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Showing 50 of 128 jobs");
    await userEvent.click(canvas.getByRole("button", { name: "Show 50 more" }));
    await expect(args.onShowMore).toHaveBeenCalledOnce();
  },
};

/** With every row in view, only the count is left. */
export const AllShown: Story = { args: { shown: 7, total: 7, onShowMore: undefined } };

/** A service that hands out pages without saying how many there are. */
export const UnknownTotal: Story = { args: { total: null } };

export const LoadingMore: Story = { args: { isLoadingMore: true } };

/** The list has more than it can show here. */
export const Capped: Story = {
  args: { shown: 500, total: 2300, onShowMore: undefined, isCapped: true },
};

/** `useShownRows` keeps the rows that are open, and adds the next ones below them. */
export const InSteps: Story = {
  render: function InSteps() {
    return <ListEnd things="jobs" {...useShownRows(70)} />;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show 20 more" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("70 jobs");
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};
