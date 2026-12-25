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

import { Row } from "@/components/ui/layout/row";

import { SegmentStatusBadge, SegmentStatusMark } from "./string-status";

const meta = {
  title: "Packages/Strings/Describing strings/String Status",
  component: SegmentStatusBadge,
  args: { status: "pending" },
} satisfies Meta<typeof SegmentStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

const statuses = ["pending", "needs_review", "reviewed", "skipped"] as const;

export const Badges: Story = {
  render: () => (
    <Row spacing="2u" wrap="wrap">
      {statuses.map((status) => (
        <SegmentStatusBadge key={status} status={status} />
      ))}
    </Row>
  ),
};

/** For narrow rows. */
export const Marks: Story = {
  render: () => (
    <Row spacing="2u">
      {statuses.map((status) => (
        <SegmentStatusMark key={status} status={status} />
      ))}
    </Row>
  ),
};
