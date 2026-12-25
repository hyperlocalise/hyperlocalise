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

import { DistributionStatusBadge } from "./distribution-status-badge";

const meta = {
  title: "Packages/Releases/Browsing distributions/Status badge",
  component: DistributionStatusBadge,
  args: { status: "live" },
  render: () => (
    <Row spacing="2u">
      {(["live", "failed", "draft", "revoked"] as const).map((status) => (
        <DistributionStatusBadge key={status} status={status} />
      ))}
    </Row>
  ),
} satisfies Meta<typeof DistributionStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
