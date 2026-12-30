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

import { BlindReview } from "./blind-review";
import { blindPairs, testSet } from "./comparing-versions.fixture";

const meta = {
  title: "Packages/AI/Comparing versions/BlindReview",
  component: BlindReview,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    pair: blindPairs[0],
    testSet,
    error: false,
    onRetry: fn(),
    comparedCount: 7,
    onChoose: fn(async () => {}),
    evalLink: <a href="#eval" />,
  },
} satisfies Meta<typeof BlindReview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText("7 strings compared")).toBeInTheDocument();
    await expect(canvas.getByText("account.welcome_back")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /The second is better/ }));
    await expect(args.onChoose).toHaveBeenLastCalledWith(blindPairs[0], "second");
    await userEvent.keyboard("3");
    await expect(args.onChoose).toHaveBeenLastCalledWith(blindPairs[0], "tie");
  },
};

export const NotSaved: Story = {
  args: {
    onChoose: fn(async () => {
      throw new Error("");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Equally good/ }));
    await expect(await canvas.findByText("Couldn't save your choice")).toBeInTheDocument();
  },
};

export const NoneLeft: Story = {
  args: { pair: null, comparedCount: 50 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open the eval" })).toBeInTheDocument();
  },
};

/** For a reviewer, who can't open the result. */
export const NoneLeftForReviewers: Story = {
  args: { pair: null, comparedCount: 50, evalLink: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Your choices help your team/)).toBeInTheDocument();
    await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
  },
};

export const Loading: Story = { args: { pair: undefined } };

export const NotLoaded: Story = { args: { pair: undefined, error: true } };
