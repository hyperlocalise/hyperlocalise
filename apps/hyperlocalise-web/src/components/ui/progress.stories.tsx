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

import { Progress, ProgressLabel, ProgressValue } from "./progress";

const meta = {
  title: "UI/Progress",
  component: Progress,
} satisfies Meta<typeof Progress>;

export default meta;
type Story = StoryObj;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-6 p-6">
      <Progress value={68}>
        <ProgressLabel>Translation coverage</ProgressLabel>
        <ProgressValue />
      </Progress>
      <Progress value={100}>
        <ProgressLabel>Provider sync</ProgressLabel>
        <ProgressValue />
      </Progress>
      <Progress value={0}>
        <ProgressLabel>QA findings resolved</ProgressLabel>
        <ProgressValue />
      </Progress>
      <Progress value={null} size="medium">
        <ProgressLabel>Preparing files</ProgressLabel>
      </Progress>
      <Progress value={100} size="medium" tone="positive">
        <ProgressLabel>German</ProgressLabel>
      </Progress>
      <Progress value={40} size="large" tone="critical">
        <ProgressLabel>French</ProgressLabel>
      </Progress>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("progressbar")[0]).toHaveAttribute("aria-valuenow", "68");
  },
};
