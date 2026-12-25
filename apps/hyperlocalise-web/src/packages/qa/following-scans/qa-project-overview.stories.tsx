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
import { fn } from "storybook/test";

import { QA_FILTER_ALL } from "@/packages/qa/reviewing-findings/qa-filters-store";

import { QaProjectBreakdown, QaProjectOverview } from "./qa-project-overview";
import { qaMqmReport, qaOlderReport, qaWebsiteReport } from "./qa-reports.fixture";

const meta = {
  title: "Packages/QA/Following scans/QA Project Overview",
  component: QaProjectOverview,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    report: qaWebsiteReport,
    reports: [qaWebsiteReport, qaOlderReport],
    cadence: "daily",
    backdrop: null,
  },
} satisfies Meta<typeof QaProjectOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What the scan found, and how that changed since the one before. */
export const Default: Story = {};

/** With MQM scoring there is a quality score too. */
export const Scored: Story = { args: { report: qaMqmReport, reports: [qaMqmReport] } };

/** The same scan by severity, check and language. Each row filters the findings. */
export const Breakdown: Story = {
  render: ({ report }) => (
    <QaProjectBreakdown
      report={report}
      locale={QA_FILTER_ALL}
      checkType={QA_FILTER_ALL}
      severity={QA_FILTER_ALL}
      onFilter={fn()}
    />
  ),
};
