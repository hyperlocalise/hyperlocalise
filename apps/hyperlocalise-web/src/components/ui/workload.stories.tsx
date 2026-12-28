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
import { expect } from "storybook/test";

import { Rows } from "./layout/rows";
import { Workload } from "./workload";

const meta = {
  title: "Components/Workload",
  component: Workload,
  tags: ["autodocs"],
  args: { openJobs: 9, dueSoonJobs: 2, overdueJobs: 1, full: 12 },
} satisfies Meta<typeof Workload>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("9 open jobs")).toBeVisible();
    await expect(canvas.getByText("1 overdue")).toBeVisible();
    await expect(canvas.getByText("2 due soon")).toBeVisible();
  },
};

/** Bars can be compared, because the same number of jobs fills each of them. */
export const SeveralPeople: Story = {
  render: ({ full }) => (
    <Rows spacing="1u">
      <Workload openJobs={12} dueSoonJobs={3} overdueJobs={2} full={full} />
      <Workload openJobs={4} dueSoonJobs={0} overdueJobs={0} full={full} />
      <Workload openJobs={1} dueSoonJobs={1} overdueJobs={0} full={full} />
      <Workload openJobs={0} dueSoonJobs={0} overdueJobs={0} full={full} />
    </Rows>
  ),
};
