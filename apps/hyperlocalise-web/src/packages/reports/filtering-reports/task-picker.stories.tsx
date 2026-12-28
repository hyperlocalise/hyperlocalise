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

import { TaskPicker } from "./task-picker";
import { createReportsSettings, reportsTasks } from "./report-settings.fixture";

const meta = {
  title: "Packages/Reports/Filtering reports/Task Picker",
  component: TaskPicker,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    value: null,
    selected: null,
    placeholder: "All tasks",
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
} satisfies Meta<typeof TaskPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Finds one task by its name. */
export const Default: Story = {};

/** A task is chosen. */
export const Chosen: Story = { args: { value: reportsTasks[0]!.id, selected: reportsTasks[0]! } };

/** The tasks couldn't be found: open it to see why. */
export const SearchFailed: Story = {
  args: {
    search: {
      setDraft: () => undefined,
      tasks: [],
      loading: false,
      failed: true,
      retry: () => undefined,
    },
  },
};
