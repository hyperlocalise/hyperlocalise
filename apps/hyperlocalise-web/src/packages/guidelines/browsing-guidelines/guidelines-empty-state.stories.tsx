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

import { GuidelinesEmptyState } from "./guidelines-empty-state";

const meta = {
  title: "Packages/Guidelines/Browsing guidelines/Empty state",
  component: GuidelinesEmptyState,
  parameters: { layout: "padded" },
  args: { addLink: <a href="#add">Add</a> },
} satisfies Meta<typeof GuidelinesEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
