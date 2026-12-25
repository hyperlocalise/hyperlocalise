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

import { AutomationRunStatusBadge } from "./run-status-badge";

const meta = {
  title: "Packages/Automations/Following runs/Run status badge",
  component: AutomationRunStatusBadge,
  tags: ["autodocs"],
  args: { status: "succeeded" },
} satisfies Meta<typeof AutomationRunStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const STATUSES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "needs_attention",
  "cancelled",
  "skipped",
];

/** Every status of a run, or of one step in it. */
export const AllStatuses: Story = {
  render: () => (
    <Row spacing="3u" wrap="wrap">
      {STATUSES.map((status) => (
        <AutomationRunStatusBadge key={status} status={status} />
      ))}
    </Row>
  ),
};

/** A status that this package doesn't know shows as it is. */
export const UnknownStatus: Story = { args: { status: "paused_by_server" } };
