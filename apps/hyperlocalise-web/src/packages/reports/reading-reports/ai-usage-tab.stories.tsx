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

import { AiUsageTab } from "./ai-usage-tab";
import { reportsAiUsage, reportsLaraAiUsage } from "./reports.fixture";

const meta = {
  title: "Packages/Reports/Reading reports/Ai Usage Tab",
  component: AiUsageTab,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    view: { state: DEFAULT_REPORTS_STATE, today: reportsToday, startedDay: "2026-03-03" },
    usage: loadedReport(reportsAiUsage),
    modelName: (id) => id,
    renderPlanLink: (label) => <a href="#plan">{label}</a>,
    onDownload: failedDownload,
    onChange: () => undefined,
  },
} satisfies Meta<typeof AiUsageTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Calls, tokens and credit, by area. */
export const Default: Story = {};

/** Lara counts characters, not tokens, so it adds a card and a column. */
export const WithLara: Story = { args: { usage: loadedReport(reportsLaraAiUsage) } };

/** The figures are loading. */
export const Loading: Story = { args: { usage: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { usage: failedReport } };
