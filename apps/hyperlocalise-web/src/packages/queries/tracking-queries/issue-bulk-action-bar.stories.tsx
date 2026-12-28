"use client";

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
import { expect, fn, screen } from "storybook/test";

import { IssueBulkActionBar } from "./issue-bulk-action-bar";
import { assignableMembersFixture } from "./listed-issues.fixture";

const meta = {
  title: "Packages/Queries/Tracking queries/Issue Bulk Action Bar",
  component: IssueBulkActionBar,
  tags: ["autodocs"],
  args: {
    selectedCount: 3,
    loadedCount: 12,
    maxSelected: 100,
    canAssign: true,
    members: assignableMembersFixture,
    isLoadingMembers: false,
    selectionLimitReached: false,
    isPending: false,
    pendingCount: 0,
    countedProgress: {},
    onSelectAllLoaded: fn(),
    onClearSelection: fn(),
    onAssign: fn(),
    onUnassign: fn(),
    onSetStatus: fn(),
    onSetPriority: fn(),
    onSetIssueType: fn(),
  },
} satisfies Meta<typeof IssueBulkActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Status" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Resolved" }));
    await expect(args.onSetStatus).toHaveBeenCalledWith("resolved");
  },
};

/** The queries are in several projects, so nobody can get them all. */
export const SeveralProjects: Story = { args: { canAssign: false } };

/** While an action runs, the bar counts what is done. */
export const Running: Story = {
  args: { isPending: true, pendingCount: 3, countedProgress: { completed: 1, total: 3 } },
};
