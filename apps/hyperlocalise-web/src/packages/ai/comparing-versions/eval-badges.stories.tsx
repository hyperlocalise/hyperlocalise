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

import { betterSummary, doneRun } from "./comparing-versions.fixture";
import { EvalBadge } from "./eval-badges";

const meta = {
  title: "Packages/AI/Comparing versions/EvalBadge",
  component: EvalBadge,
  tags: ["autodocs"],
  args: { run: doneRun },
} satisfies Meta<typeof EvalBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const All: Story = {
  render: () => (
    <Row spacing="2u" wrap="wrap">
      {(["preparing", "running", "failed", "cancelled"] as const).map((status) => (
        <EvalBadge key={status} run={{ status, summary: null }} />
      ))}
      <EvalBadge run={{ status: "preparing", waiting: true, summary: null }} />
      {(["better", "worse", "no_clear_difference", "too_few"] as const).map((outcome) => (
        <EvalBadge key={outcome} run={{ status: "done", summary: { ...betterSummary, outcome } }} />
      ))}
      <EvalBadge run={doneRun} judgeCheck={{ status: "not_trusted" }} />
    </Row>
  ),
};
