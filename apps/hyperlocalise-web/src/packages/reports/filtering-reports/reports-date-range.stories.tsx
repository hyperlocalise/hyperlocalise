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

import { ReportsDateRange } from "./reports-date-range";
import { createReportsSettings } from "./report-settings.fixture";
import { DEFAULT_REPORTS_STATE } from "./reports-url-state";

const meta = {
  title: "Packages/Reports/Filtering reports/Reports Date Range",
  component: ReportsDateRange,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  render: function Render(args) {
    const [state, setState] = useState(args.state);
    return (
      <ReportsDateRange
        {...args}
        state={state}
        onChange={(change) => setState((current) => ({ ...current, ...change }))}
      />
    );
  },
  args: {
    state: DEFAULT_REPORTS_STATE,
    settings: createReportsSettings(),
    onChange: () => undefined,
  },
} satisfies Meta<typeof ReportsDateRange>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The last 28 days, unless something else is chosen. */
export const Default: Story = {};

/** Days the person picked. */
export const CustomDates: Story = {
  args: {
    state: {
      ...DEFAULT_REPORTS_STATE,
      range: "custom",
      from: "2026-10-01",
      to: "2026-10-15",
    },
  },
};
