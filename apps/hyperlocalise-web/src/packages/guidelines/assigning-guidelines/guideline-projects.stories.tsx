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

import { GuidelineProjects } from "./guideline-projects";

const meta = {
  title: "Packages/Guidelines/Assigning guidelines/Projects",
  component: GuidelineProjects,
  parameters: { layout: "padded" },
  args: {
    isGlobal: false,
    assigned: [
      { id: "app", name: "Mobile app" },
      { id: "site", name: "Marketing site" },
    ],
    available: [{ id: "help", name: "Help center" }],
    loading: false,
    loadFailed: false,
    onRetry: fn(),
    canUpdate: true,
    renderProjectLink: (project, className) => (
      <a href={`#${project.id}`} className={className}>
        {project.name}
      </a>
    ),
    onScopeChange: fn(async () => undefined),
    onAssign: fn(async () => undefined),
    onUnassign: async () => undefined,
  },
} satisfies Meta<typeof GuidelineProjects>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The row stays with Undo. */
export const Unassigned: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Unassign" })[0]!);
    await expect(
      await canvas.findByRole("button", { name: "Undo unassigning Mobile app" }),
    ).toHaveFocus();
  },
};

/** The notice is under the project that could not be unassigned. */
export const UnassignFailed: Story = {
  args: {
    onUnassign: async () => {
      throw new Error("This project is archived. Restore it first.");
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Unassign" })[0]!);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("This project is archived");
  },
};

export const AllProjects: Story = { args: { isGlobal: true, assigned: [] } };

export const ReadOnly: Story = { args: { canUpdate: false } };

export const LoadFailed: Story = { args: { loadFailed: true } };
