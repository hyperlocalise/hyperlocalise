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
import { expect, userEvent } from "storybook/test";

import { buildJobActivity } from "./job-activity";
import {
  inProgressJobEvents,
  JOB_ACTIVITY_FIXTURE_START,
  timedOutJobEvents,
} from "./job-activity.fixture";
import { JobAgentStatusPanel } from "./job-agent-status-panel";

const fresh = {
  isPrevious: false,
  loadFailed: false,
  now: JOB_ACTIVITY_FIXTURE_START + 5 * 60 * 1000,
};

const meta = {
  title: "Packages/Jobs/Following jobs/Agent status panel",
  component: JobAgentStatusPanel,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="max-w-xs">
        <Story />
      </div>
    ),
  ],
  args: {
    jobStatus: "running",
    targetLocales: ["fr-FR", "de-DE", "ja-JP"],
    laterOpenJobCount: 0,
    activity: {
      ...fresh,
      items: buildJobActivity(inProgressJobEvents, { jobStatus: "running" }),
    },
    properties: { statusLabel: "In progress", assignee: { text: "Agent" }, dueDate: null },
  },
} satisfies Meta<typeof JobAgentStatusPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {};

/** The languages that failed come first, with the strings they still need. */
export const Failed: Story = {
  args: {
    jobStatus: "failed",
    targetLocales: ["fr-FR", "de-DE"],
    laterOpenJobCount: 1,
    activity: { ...fresh, items: buildJobActivity(timedOutJobEvents, { jobStatus: "failed" }) },
    properties: { statusLabel: "Failed", assignee: { text: "Agent" }, dueDate: null },
  },
};

/** The agent has not started, so only the job's own languages are known. */
export const Queued: Story = {
  args: {
    jobStatus: "queued",
    targetLocales: ["fr-FR", "de-DE", "ja-JP", "es-ES", "it-IT", "pt-BR", "ko-KR"],
    activity: { ...fresh, items: [] },
    properties: { statusLabel: "Queued", assignee: { text: "Agent" }, dueDate: null },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /2 more/ }));
    await expect(canvas.getByText(/^Korean/)).toBeInTheDocument();
  },
};
