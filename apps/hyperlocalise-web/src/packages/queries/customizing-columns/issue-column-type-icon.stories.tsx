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

import { IssueColumnTypeIcon } from "./issue-column-type-icon";

const meta = {
  title: "Packages/Queries/Customizing columns/Issue Column Type Icon",
  component: IssueColumnTypeIcon,
  tags: ["autodocs"],
  args: { type: "text" },
} satisfies Meta<typeof IssueColumnTypeIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Words: Story = {};

export const Choice: Story = { args: { type: "select" } };

export const Person: Story = { args: { type: "user" } };
