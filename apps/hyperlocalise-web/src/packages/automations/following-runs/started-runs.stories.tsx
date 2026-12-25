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

import type { AutomationRun } from "./automation-run";
import { runsFixture } from "./runs.fixture";
import { AutomationStartedRuns } from "./started-runs";

const run: AutomationRun = { ...runsFixture[0]!, id: "started" };

const meta = {
  title: "Packages/Automations/Following runs/Started runs",
  component: AutomationStartedRuns,
  tags: ["autodocs"],
  args: {
    started: { runId: "started" },
    recentRuns: [{ ...run, status: "running" }],
    onShowRuns: () => {},
    onDismiss: () => {},
  },
} satisfies Meta<typeof AutomationStartedRuns>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page follows the run that someone just started. */
export const Default: Story = {};

export const Succeeded: Story = {
  args: { recentRuns: [run] },
};

/** Says why, in one line. */
export const Failed: Story = {
  args: { recentRuns: [{ ...runsFixture[1]!, id: "started" }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("GitHub sync failed")).toBeInTheDocument();
  },
};

/** One run for each chosen source file. */
export const SeveralRuns: Story = {
  args: {
    started: { count: 3, knownRunIds: ["old"] },
    recentRuns: [
      { ...run, id: "a", triggerSource: "source_upload" },
      { ...run, id: "b", triggerSource: "source_upload", status: "running" },
      { ...run, id: "old", triggerSource: "source_upload" },
    ],
  },
};
