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

import { betterSummary, namedRun, unchecked } from "./comparing-versions.fixture";
import { EvalList } from "./eval-list";

const meta = {
  title: "Packages/AI/Comparing versions/EvalList",
  component: EvalList,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    evals: [
      namedRun({ id: "1", status: "running", summary: null }),
      namedRun({ id: "2" }),
      { ...namedRun({ id: "5" }), judgeCheck: { ...unchecked, status: "not_trusted" } },
      namedRun({ id: "3", summary: { ...betterSummary, outcome: "no_clear_difference" } }),
      namedRun({ id: "4", status: "failed", summary: null }),
    ],
    error: false,
    onRetry: fn(),
    onNew: fn(),
    renderLink: ({ run }, name) => <a href={`#${run.id}`}>{name}</a>,
  },
} satisfies Meta<typeof EvalList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText("New version is better")).toBeInTheDocument();
    await expect(canvas.getByText("Result not reliable")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "New eval" }));
    await expect(args.onNew).toHaveBeenCalledOnce();
  },
};

export const NoneYet: Story = {
  args: { evals: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("button", { name: "New eval" })).toHaveLength(1);
  },
};

export const Loading: Story = { args: { evals: undefined } };

export const NotLoaded: Story = {
  args: { evals: undefined, error: true },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText("Couldn't load the evals")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /try again/i }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};
