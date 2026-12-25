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

import { ReportsFilterBar } from "./reports-filter-bar";
import { createReportsSettings, reportsTasks } from "./report-settings.fixture";
import { DEFAULT_REPORTS_STATE } from "./reports-url-state";

const meta = {
  title: "Packages/Reports/Filtering reports/Reports Filter Bar",
  component: ReportsFilterBar,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  render: function Render(args) {
    const [state, setState] = useState(args.state);
    return (
      <ReportsFilterBar
        {...args}
        state={state}
        onChange={(change) => setState((current) => ({ ...current, ...change }))}
      />
    );
  },
  args: {
    tab: "words",
    state: DEFAULT_REPORTS_STATE,
    settings: createReportsSettings(),
    taskSearch: {
      setDraft: () => undefined,
      tasks: reportsTasks,
      loading: false,
      failed: false,
      retry: () => undefined,
      onOpen: () => undefined,
    },
    chosenTask: { tasks: [], isError: false, isFetching: false, retry: () => undefined },
    people: { members: [{ userId: "user_mina", name: "Mina Park" }], loading: false },
    tasksPicker: null,
    onChange: () => undefined,
    onOpenRates: () => undefined,
  },
} satisfies Meta<typeof ReportsFilterBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The filters Word counts can use. */
export const WordCounts: Story = {};

/** Filters that are on show what they narrow the report to. */
export const Filtered: Story = {
  args: {
    tab: "contributors",
    state: { ...DEFAULT_REPORTS_STATE, projectId: "project_web", targetLocale: "de-DE" },
  },
};

/** Cost estimate has rates instead of dates. */
export const CostEstimate: Story = { args: { tab: "estimate" } };

/** On a project's own page, the project can't be changed. */
export const OneProject: Story = { args: { fixedProjectId: "project_web" } };
