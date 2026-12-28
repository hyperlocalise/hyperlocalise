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

import { Text } from "@/components/ui/typography";
import {
  createReportsSettings,
  reportsToday,
} from "@/packages/reports/filtering-reports/report-settings.fixture";

import { LogTimeDialog } from "./log-time-dialog";

const failedSave = (): Promise<never> =>
  Promise.reject(new Error("The server took too long to answer."));

const meta = {
  title: "Packages/Reports/Logging time/Log Time Dialog",
  component: LogTimeDialog,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    today: reportsToday,
    projects: createReportsSettings().projects,
    projectId: "project_web",
    jobId: "job_release",
    onLog: (): Promise<unknown> => Promise.resolve(),
    onSaved: () => undefined,
    onClose: () => undefined,
  },
} satisfies Meta<typeof LogTimeDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Logs time on a task that is already known. */
export const OneTask: Story = {};

/** On the Reports page, the task is chosen first. */
export const ChoosesTask: Story = {
  args: { jobId: null, renderTaskPicker: () => <Text>The task picker</Text> },
};

/** Save it to see what a failure looks like. */
export const SaveFails: Story = {
  args: { onLog: failedSave },
};
