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

import { CostsTab } from "./costs-tab";
import { reportsCosts } from "./reports.fixture";

const meta = {
  title: "Packages/Reports/Reading reports/Costs Tab",
  component: CostsTab,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    costs: loadedReport(reportsCosts),
    onDownload: failedDownload,
  },
} satisfies Meta<typeof CostsTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What people and AI cost in these dates. */
export const Default: Story = {};

/** The figures are loading. */
export const Loading: Story = { args: { costs: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { costs: failedReport } };
