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
import { reportsCostEstimate } from "@/packages/reports/pricing-work/pricing-work.fixture";
import {
  failedDownload,
  failedReport,
  loadedReport,
  loadingReport,
} from "@/packages/reports/showing-figures/report-read.fixture";

import { CostEstimateTab } from "./cost-estimate-tab";

const meta = {
  title: "Packages/Reports/Reading reports/Cost Estimate Tab",
  component: CostEstimateTab,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    quoteSender: { name: "Acme", flagUrl: () => null },
    view: { state: DEFAULT_REPORTS_STATE, today: reportsToday, startedDay: "2026-03-03" },
    estimate: loadedReport({ ...reportsCostEstimate, unit: "words" as const }),
    onDownload: failedDownload,
    onDownloadQuote: failedDownload,
    onChange: () => undefined,
  },
} satisfies Meta<typeof CostEstimateTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What the chosen work should cost. */
export const Default: Story = {};

/** The figures are loading. */
export const Loading: Story = { args: { estimate: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { estimate: failedReport } };
