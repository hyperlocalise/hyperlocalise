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
import { expect, fn } from "storybook/test";

import { ProjectDueDate, ProjectDueDateButton } from "./project-due-date";

const meta = {
  title: "Packages/Projects/Tracking projects/Project due date",
  component: ProjectDueDate,
  args: { project: { dueAt: "2031-03-15T12:59:59.000Z", openJobCount: 2 } },
} satisfies Meta<typeof ProjectDueDate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Overdue: Story = {
  args: { project: { dueAt: "2020-03-01T12:59:59.000Z", openJobCount: 2 } },
};

/** All its jobs are done, so the date that has passed is no problem. */
export const Finished: Story = {
  args: { project: { dueAt: "2020-03-01T12:59:59.000Z", openJobCount: 0 } },
};

/** The date as a button that opens a calendar. */
export const Changeable: Story = {
  args: { project: { dueAt: null, openJobCount: 2 } },
  render: ({ project }) => <ProjectDueDateButton project={project} onChange={fn()} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toBeEnabled();
  },
};
