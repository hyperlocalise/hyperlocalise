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

import { WordCountsTab } from "./word-counts-tab";
import {
  createReportsTaskWordCounts,
  createReportsWordCounts,
  createReportsWordSeries,
} from "./reports.fixture";

const chosen = { unit: "words", step: "translation", mode: "arrived" } as const;

const meta = {
  title: "Packages/Reports/Reading reports/Word Counts Tab",
  component: WordCountsTab,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    view: { state: DEFAULT_REPORTS_STATE, today: reportsToday, startedDay: "2026-03-03" },
    counts: loadedReport({ ...createReportsWordCounts(), ...chosen, groupBy: "project" as const }),
    series: loadedReport(createReportsWordSeries()),
    onDownload: failedDownload,
    onChange: () => undefined,
  },
} satisfies Meta<typeof WordCountsTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Words that arrived, by match band and project. */
export const ByProject: Story = {};

/** A row per task and language. */
export const ByTask: Story = {
  args: {
    view: {
      state: { ...DEFAULT_REPORTS_STATE, groupBy: "task" },
      today: reportsToday,
      startedDay: "2026-03-03",
    },
    counts: loadedReport({ ...createReportsTaskWordCounts(), ...chosen, groupBy: "task" as const }),
  },
};

/** The figures are loading. */
export const Loading: Story = { args: { counts: loadingReport, series: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { counts: failedReport, series: failedReport } };
