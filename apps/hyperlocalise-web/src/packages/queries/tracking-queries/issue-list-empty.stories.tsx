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
import { fn } from "storybook/test";

import { IssueListEmpty } from "./issue-list-empty";

const meta = {
  title: "Packages/Queries/Tracking queries/Issue List Empty",
  component: IssueListEmpty,
  tags: ["autodocs"],
} satisfies Meta<typeof IssueListEmpty>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody has an open question. */
export const NoQueries: Story = {};

/** There are queries, but the filters hide them. */
export const NoMatches: Story = {
  args: {
    nothingFound: { query: "price", isFiltered: true, onClearSearch: fn(), onClearFilters: fn() },
  },
};
