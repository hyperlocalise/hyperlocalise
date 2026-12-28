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

import { DomainStatusBadge } from "./domain-status-badge";

const meta = {
  title: "Packages/Domains/Tracking domains/Domain status badge",
  component: DomainStatusBadge,
  tags: ["autodocs"],
  args: { status: "verified" },
} satisfies Meta<typeof DomainStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Verified: Story = {};

/** The owner still has to add the record to the domain. */
export const Pending: Story = { args: { status: "pending_verification" } };
