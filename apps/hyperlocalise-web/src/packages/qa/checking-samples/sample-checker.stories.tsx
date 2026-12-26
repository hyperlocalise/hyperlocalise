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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { finishedStrings, sampleRules, unfinishedStrings } from "./sample.fixture";
import { SampleChecker } from "./sample-checker";

const meta = {
  title: "Packages/QA/Checking samples/Sample Checker",
  component: SampleChecker,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    sourceLocale: "en-US",
    targetLocale: "de-DE",
    strings: unfinishedStrings(5),
    rules: { passMark: 95 },
    onClose: fn(),
    onChecked: fn(async () => {}),
    onMark: fn(async (stringId, values) => ({ ...values, id: `${stringId}-new` })),
    onUnmark: fn(async () => {}),
    onFinish: fn(async () => {}),
  },
} satisfies Meta<typeof SampleChecker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens on the first string that isn't checked. */
export const Default: Story = {};

/** Enter goes on, E opens the form and B goes back. */
export const ByKeyboard: Story = {
  tags: ["!autodocs"],
  play: async ({ args }) => {
    await userEvent.keyboard("{Enter}");
    await expect(screen.getByRole("heading", { name: "String 7 of 26" })).toBeVisible();
    await expect(args.onChecked).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("e");
    await userEvent.click(await screen.findByRole("button", { name: /Add error/ }));
    await waitFor(() => expect(args.onMark).toHaveBeenCalledTimes(1));
    await expect(await screen.findByRole("button", { name: /Next/ })).toBeVisible();
    await userEvent.keyboard("b");
    await expect(screen.getByRole("heading", { name: "String 6 of 26" })).toBeVisible();
  },
};

/** It lost more points than it may, so the reviewer can stop. */
export const CannotPass: Story = { args: { strings: unfinishedStrings(9), rules: sampleRules } };

/** Every string is checked, and the reviewer sends the result. */
export const AllChecked: Story = {
  args: { strings: finishedStrings },
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Finish check" }));
    await expect(args.onFinish).toHaveBeenCalledWith({ stoppedEarly: false });
  },
};

/** The next string shows at once. When the save fails, the notice leads back to the string. */
export const SaveFailed: Story = {
  args: {
    onChecked: fn(async () => {
      throw new Error("You're offline.");
    }),
  },
  play: async () => {
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: "Go to string 6" }));
    await expect(screen.getByRole("heading", { name: "String 6 of 26" })).toBeVisible();
  },
};
