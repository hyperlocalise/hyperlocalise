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

import { storyExperiment } from "./running-experiments.fixture";
import { HyperlabStatusBadge } from "./status-badge";

const PAST = "2020-01-01T00:00:00.000Z";
const FUTURE = "2099-01-01T00:00:00.000Z";

const meta = {
  title: "Packages/Hyperlab/Running experiments/StatusBadge",
  component: HyperlabStatusBadge,
  tags: ["autodocs"],
  args: { experiment: storyExperiment },
} satisfies Meta<typeof HyperlabStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Draft, scheduled, running, ended and archived. Scheduled, running and ended are all saved as active. */
export const EveryStatus: Story = {
  render: () => (
    <Row spacing="2u" wrap="wrap" constrainChildren={false}>
      <HyperlabStatusBadge experiment={{ status: "draft", startAt: PAST, endAt: FUTURE }} />
      <HyperlabStatusBadge experiment={{ status: "active", startAt: FUTURE, endAt: FUTURE }} />
      <HyperlabStatusBadge experiment={{ status: "active", startAt: PAST, endAt: FUTURE }} />
      <HyperlabStatusBadge experiment={{ status: "active", startAt: PAST, endAt: PAST }} />
      <HyperlabStatusBadge experiment={{ status: "archived", startAt: PAST, endAt: FUTURE }} />
    </Row>
  ),
};
