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

import { finishedStrings, unfinishedStrings } from "./sample.fixture";
import { SampleStrings } from "./sample-strings";

const meta = {
  title: "Packages/QA/Checking samples/Sample Strings",
  component: SampleStrings,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { strings: finishedStrings, sourceLocale: "en-US", targetLocale: "de-DE" },
} satisfies Meta<typeof SampleStrings>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The strings with errors first, random and risky apart. */
export const Default: Story = {};

/** The reviewer stopped early, so some strings were never looked at. */
export const StoppedEarly: Story = { args: { strings: unfinishedStrings(4) } };

/** Nothing was found, so every string shows. */
export const NoErrors: Story = {
  args: { strings: finishedStrings.map((string) => ({ ...string, errors: [] })) },
};
