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
import { useState } from "react";

import { Text } from "@/components/ui/typography";
import { createReportsSettings } from "@/packages/reports/filtering-reports/report-settings.fixture";
import { MEMBER_TABS, REPORTS_TABS } from "@/packages/reports/filtering-reports/reports-url-state";

import { ReportsLayout, ReportsSkeleton } from "./reports-layout";

const meta = {
  title: "Packages/Reports/Reading reports/Reports Layout",
  component: ReportsLayout,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  render: function Render(args) {
    const [tab, setTab] = useState(args.tab);
    return <ReportsLayout {...args} tab={tab} onTabChange={setTab} />;
  },
  args: {
    tab: "words",
    tabs: REPORTS_TABS,
    settings: createReportsSettings(),
    savedViews: null,
    renderFilterBar: (leading) => leading,
    onTabChange: () => undefined,
    children: <Text>The open report</Text>,
  },
} satisfies Meta<typeof ReportsLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every report, in a few groups. */
export const Default: Story = {};

/** People who can't see money see only their own time. */
export const Member: Story = {
  args: { tab: "time", tabs: MEMBER_TABS, settings: createReportsSettings({ financial: false }) },
};

/** The page is loading. */
export const Loading: Story = { render: () => <ReportsSkeleton /> };
