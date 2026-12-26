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

import {
  failedToLoad,
  loaded,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabExperimentActivity } from "./experiment-activity";

const meta = {
  title: "Packages/Hyperlab/Editing experiments/HyperlabExperimentActivity",
  component: HyperlabExperimentActivity,
  tags: ["autodocs"],
  args: {
    entries: loaded([
      {
        id: "3",
        createdAt: "2026-09-08T04:30:00.000Z",
        eventType: "experiment.updated",
        actorName: "Ana Silva",
        status: "active",
      },
      {
        id: "2",
        createdAt: "2026-09-07T10:00:00.000Z",
        eventType: "experiment.updated",
        actorName: "Ken Mori",
        part: "flags",
      },
      {
        id: "1",
        createdAt: "2026-09-06T09:00:00.000Z",
        eventType: "experiment.created",
        actorName: null,
      },
    ]),
    isForbidden: false,
    hasMore: true,
    isLoadingMore: false,
    onLoadMore: fn(),
  },
} satisfies Meta<typeof HyperlabExperimentActivity>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show more" }));
    await expect(args.onLoadMore).toHaveBeenCalled();
  },
};

export const NoActivity: Story = {
  args: { entries: loaded([]), hasMore: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No activity yet")).toBeInTheDocument();
  },
};

export const NotAllowed: Story = {
  args: { entries: failedToLoad(), isForbidden: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Only workspace operators can see activity."),
    ).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { entries: stillLoading() },
};
