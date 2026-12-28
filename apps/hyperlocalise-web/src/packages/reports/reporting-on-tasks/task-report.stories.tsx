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

import {
  failedDownload,
  failedReport,
  loadedReport,
  loadingReport,
} from "@/packages/reports/showing-figures/report-read.fixture";

import { TaskReport } from "./task-report";
import { memberTaskReport, reportsTaskReport } from "./task-report.fixture";

const meta = {
  title: "Packages/Reports/Reporting on tasks/Task Report",
  component: TaskReport,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    report: loadedReport(reportsTaskReport),
    analysis: [{ step: "translation", status: "done", incomplete: false, strings: 120 }],
    step: "translation",
    unit: "words",
    financial: true,
    reloading: false,
    onStepChange: () => undefined,
    onUnitChange: () => undefined,
    onDownload: failedDownload,
    renderReportsLink: (_task, label) => <a href="#reports">{label}</a>,
    renderLogTimeDialog: () => null,
    renderEditTimeDialog: () => null,
    renderPricingDialog: () => null,
  },
} satisfies Meta<typeof TaskReport>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The task's words, cost, time and pricing. */
export const WithCosts: Story = {};

/** People who can't see money see only their own time. */
export const Member: Story = {
  args: { report: loadedReport(memberTaskReport()), financial: false },
};

/** The task's strings are still being counted. */
export const Counting: Story = {
  args: {
    report: loadedReport({
      ...reportsTaskReport,
      words: { ...reportsTaskReport.words!, rows: [] },
    }),
    analysis: [{ step: "translation", status: "pending", incomplete: false, strings: null }],
  },
};

/** The figures are loading. */
export const Loading: Story = { args: { report: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { report: failedReport } };
