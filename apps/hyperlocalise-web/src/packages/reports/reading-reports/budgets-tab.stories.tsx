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

import { reportsBudgets } from "@/packages/reports/pricing-work/pricing-work.fixture";
import {
  failedDownload,
  failedReport,
  loadedReport,
  loadingReport,
} from "@/packages/reports/showing-figures/report-read.fixture";

import { BudgetsTab } from "./budgets-tab";

const meta = {
  title: "Packages/Reports/Reading reports/Budgets Tab",
  component: BudgetsTab,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    budgets: loadedReport(reportsBudgets),
    canManage: true,
    projectId: null,
    onDownload: failedDownload,
    renderSetBudgetDialog: () => null,
  },
} satisfies Meta<typeof BudgetsTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each project's budget, what is spent and what is still to come. */
export const Default: Story = {};

/** No project has a budget yet. */
export const NoBudgets: Story = { args: { budgets: loadedReport([]) } };

/** The figures are loading. */
export const Loading: Story = { args: { budgets: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { budgets: failedReport } };
