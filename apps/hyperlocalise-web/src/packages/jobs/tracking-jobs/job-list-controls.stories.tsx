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
import { expect, fn, within } from "storybook/test";

import { JobListControls } from "./job-list-controls";

const meta = {
  title: "Packages/Jobs/Tracking jobs/List controls",
  component: JobListControls,
  args: {
    view: "row",
    views: ["row", "kanban"],
    onViewChange: fn(),
    showProject: true,
    showNumbers: true,
    isEmpty: false,
  },
} satisfies Meta<typeof JobListControls>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A project's jobs are a list or a board. */
export const Default: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Display options" }));
    const board = await within(canvasElement.ownerDocument.body).findByRole("radio", {
      name: "Board",
    });
    await userEvent.click(board);
    await expect(args.onViewChange).toHaveBeenCalledWith("kanban");
  },
};

/** The workspace's jobs are only a list, so there is nothing to switch. */
export const OnlyList: Story = { args: { views: ["row"] } };
