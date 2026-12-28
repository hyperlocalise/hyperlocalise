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

import { Text } from "@/components/ui/typography";

import {
  ReportEmpty,
  ReportLoadFailed,
  ReportPager,
  ReportSection,
  ReportSectionState,
} from "./report-section";
import { failedReport, loadingReport } from "./report-read.fixture";

const meta = {
  title: "Packages/Reports/Showing figures/Report Section",
  component: ReportSection,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    title: "Finished words",
    description: "Words people finished in these dates.",
    children: <Text>12,480 words</Text>,
  },
} satisfies Meta<typeof ReportSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A titled part of a report. */
export const Default: Story = {};

/** Its figures are loading. */
export const Loading: Story = {
  args: { children: <ReportSectionState query={loadingReport}>{() => null}</ReportSectionState> },
};

/** Its figures couldn't load. */
export const Failed: Story = {
  args: { children: <ReportSectionState query={failedReport}>{() => null}</ReportSectionState> },
};

/** The page is already up, but the last reload failed, so its figures may be old. */
export const FailedReload: Story = {
  args: { children: <ReportLoadFailed kept retry={() => undefined} /> },
};

/** Nothing in the chosen dates. */
export const Empty: Story = { args: { children: <ReportEmpty /> } };

/** More rows than fit on one page. */
export const Paged: Story = {
  args: { children: <ReportPager page={2} pageSize={50} total={180} onPage={() => undefined} /> },
};
