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

import { DomainHeaderEnd, DomainPageHeader } from "./domain-page-header";
import { DomainStatusBadge } from "./domain-status-badge";

const meta = {
  title: "Packages/Domains/Tracking domains/Domain page header",
  component: DomainPageHeader,
  args: { domainKey: "acme.com" },
} satisfies Meta<typeof DomainPageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** One domain's pages show whether it is verified. */
export const WithStatus: Story = { args: { badge: <DomainStatusBadge status="verified" /> } };

/** The page below puts when it was measured at the end of the title. */
export const WithEnd: Story = {
  args: {
    badge: <DomainStatusBadge status="verified" />,
    children: <DomainHeaderEnd>Measured Sep 10, 2026</DomainHeaderEnd>,
  },
};
