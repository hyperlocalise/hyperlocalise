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

import { TasksPicker } from "./tasks-picker";
import { createReportsSettings, reportsTasks } from "./report-settings.fixture";

const meta = {
  title: "Packages/Reports/Filtering reports/Tasks Picker",
  component: TasksPicker,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    value: [],
    picked: new Map(),
    lookup: { tasks: [], isError: false, isFetching: false, retry: () => undefined },
    search: {
      setDraft: () => undefined,
      tasks: reportsTasks,
      loading: false,
      failed: false,
      retry: () => undefined,
    },
    projects: createReportsSettings().projects,
    onChange: () => undefined,
  },
} satisfies Meta<typeof TasksPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Finds the tasks to add up. */
export const Default: Story = {};

/** Two tasks are chosen. */
export const Chosen: Story = {
  args: {
    value: reportsTasks.slice(0, 2).map((task) => task.id),
    picked: new Map(reportsTasks.map((task) => [task.id, task])),
  },
};
