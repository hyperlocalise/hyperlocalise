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
import { expect, fn, screen } from "storybook/test";

import { SampleWorkspace } from "./sample-workspace";

const meta = {
  title: "Packages/Workspace/Editing workspace/Sample workspace",
  component: SampleWorkspace,
  args: {
    projects: null,
    isChecking: false,
    checkFailed: false,
    steps: null,
    isAdding: false,
    isRemoveOpen: false,
    isRemoving: false,
    removeError: null,
    renderProjectLink: (projectId) => <a href={`#${projectId}`} />,
    onAdd: fn(),
    onRemoveOpenChange: fn(),
    onRemove: fn(),
  },
} satisfies Meta<typeof SampleWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onAdd).toHaveBeenCalled();
  },
};

export const Adding: Story = {
  args: {
    isAdding: true,
    steps: { projects: "done", knowledge: "running", guidelines: "pending" },
  },
};

/** The plan has no guidelines, so that step was skipped. */
export const Added: Story = {
  args: {
    projects: [
      { id: "project_1", name: "Sample mobile app" },
      { id: "project_2", name: "Sample website" },
    ],
    steps: { projects: "done", knowledge: "done", guidelines: "skipped" },
  },
};

export const RemoveFailed: Story = {
  args: {
    projects: [{ id: "project_1", name: "Sample mobile app" }],
    isRemoveOpen: true,
    removeError: new Error("A job is still running."),
  },
  play: async () => {
    await expect(await screen.findByText("A job is still running.")).toBeInTheDocument();
  },
};
