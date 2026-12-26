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

import { createReportsSettings } from "@/packages/reports/filtering-reports/report-settings.fixture";
import { loadedReport } from "@/packages/reports/showing-figures/report-read.fixture";

import { SetBudgetDialog } from "./set-budget-dialog";
import { reportsBudgets } from "./pricing-work.fixture";

const meta = {
  title: "Packages/Reports/Pricing work/Set Budget Dialog",
  component: SetBudgetDialog,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    budgets: loadedReport(reportsBudgets),
    projects: createReportsSettings().projects,
    rateCardNames: ["Standard 2026"],
    projectId: reportsBudgets[0]!.projectId,
    onSave: () => Promise.resolve(),
    onSaved: () => undefined,
    onClose: () => undefined,
  },
} satisfies Meta<typeof SetBudgetDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Changes a project's budget. */
export const OneProject: Story = {};

/** On the workspace's page, the project is chosen first. */
export const ChoosesProject: Story = { args: { projectId: null } };
