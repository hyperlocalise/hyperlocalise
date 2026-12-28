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

import { ContributorsTab } from "./contributors-tab";
import { reportsContributors } from "./reports.fixture";

const meta = {
  title: "Packages/Reports/Reading reports/Contributors Tab",
  component: ContributorsTab,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    view: { state: DEFAULT_REPORTS_STATE, today: reportsToday, startedDay: "2026-03-03" },
    contributors: loadedReport(reportsContributors),
    pictureOf: () => null,
    onDownload: failedDownload,
    onChange: () => undefined,
  },
} satisfies Meta<typeof ContributorsTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What each person and AI finished. */
export const Default: Story = {};

/** The figures are loading. */
export const Loading: Story = { args: { contributors: loadingReport } };

/** The figures couldn't load. */
export const Failed: Story = { args: { contributors: failedReport } };
