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
import { expect, fn, userEvent, within } from "storybook/test";

import { FirstStringsBar } from "./first-strings-bar";
import { FIRST_STRINGS_STEPS } from "./first-strings-store";

const meta = {
  title: "Content editor/Starting first strings/FirstStringsBar",
  component: FirstStringsBar,
  parameters: { layout: "fullscreen" },
  args: {
    steps: FIRST_STRINGS_STEPS,
    doneSteps: [],
    onHide: fn(),
    onShowStep: { "memory-match": fn(), "qa-check": fn(), query: fn() },
  },
} satisfies Meta<typeof FirstStringsBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstVisit: Story = {
  play: async ({ args, canvasElement }) => {
    const bar = within(canvasElement);
    await userEvent.click(bar.getByRole("button", { name: /^Use a memory match/ }));
    await expect(args.onShowStep["memory-match"]).toHaveBeenCalledOnce();
    await userEvent.click(bar.getByRole("button", { name: "Hide" }));
    await expect(args.onHide).toHaveBeenCalledOnce();
  },
};

export const OneDone: Story = { args: { doneSteps: ["memory-match"] } };

/** Steps can be done in any order; the first one left is the next. */
export const DoneOutOfOrder: Story = { args: { doneSteps: ["draft", "query"] } };

export const AllDone: Story = { args: { doneSteps: FIRST_STRINGS_STEPS } };

/** A project from Crowdin has no drafts and no queries here. */
export const FewerSteps: Story = { args: { steps: ["memory-match", "qa-check"] } };
