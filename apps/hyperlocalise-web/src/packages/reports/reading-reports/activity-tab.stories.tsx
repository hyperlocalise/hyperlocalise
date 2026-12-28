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

import { reportsToday } from "@/packages/reports/filtering-reports/report-settings.fixture";
import { DEFAULT_REPORTS_STATE } from "@/packages/reports/filtering-reports/reports-url-state";
import {
  failedDownload,
  failedReport,
  loadedReport,
  loadingReport,
} from "@/packages/reports/showing-figures/report-read.fixture";

import { ActivityTab } from "./activity-tab";
import { reportsActivity, reportsStepTimes } from "./reports.fixture";

const meta = {
  title: "Packages/Reports/Reading reports/Activity Tab",
  component: ActivityTab,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    view: { state: DEFAULT_REPORTS_STATE, today: reportsToday, startedDay: "2026-03-03" },
    activity: loadedReport(reportsActivity),
    stepTimes: loadedReport(reportsStepTimes),
    workflowStepName: (nodeType) => nodeType,
    onDownloadStepTimes: failedDownload,
    onChange: () => undefined,
  },
} satisfies Meta<typeof ActivityTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Words finished, by whom and in which language, and the time each step took. */
export const Default: Story = {};

/** On a phone the headline has its own line, and the other figures sit two by two. */
export const OnAPhone: Story = { globals: { viewport: { value: "mobile1", isRotated: false } } };

/** Large figures wrap rather than being cut off. */
export const LargeFiguresOnAPhone: Story = {
  globals: OnAPhone.globals,
  args: {
    activity: loadedReport({
      ...reportsActivity,
      current: {
        ...reportsActivity.current,
        source: 1_234_567_890,
        arrived: 1_234_567_890,
        arrivedDone: 987_654_321,
        finished: 1_234_567_890,
        reviewed: 123_456_789,
      },
    }),
  },
};

/** The figures are loading. */
export const Loading: Story = { args: { activity: loadingReport, stepTimes: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { activity: failedReport, stepTimes: failedReport } };
