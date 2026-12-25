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

import { SplitBar } from "./split-bar";

const meta = {
  title: "UI/SplitBar",
  component: SplitBar,
  tags: ["autodocs"],
  args: {
    label: "How visitors are split",
    parts: [
      { key: "control", label: "control", value: 50, valueLabel: "50%", color: "grey" },
      { key: "short", label: "short-headline", value: 25, valueLabel: "25%", color: "blue" },
      { key: "long", label: "long-headline", value: 25, valueLabel: "25%", color: "teal" },
    ],
  },
  argTypes: { parts: { control: false } },
} satisfies Meta<typeof SplitBar>;

export default meta;
type Story = StoryObj<typeof SplitBar>;

/** Each part has its name and share below the bar. */
export const Default: Story = {};

/** `empty` is for what is left over. */
export const LeftOver: Story = {
  args: {
    parts: [
      { key: "control", label: "control", value: 20, valueLabel: "20%", color: "grey" },
      { key: "new", label: "new-headline", value: 20, valueLabel: "20%", color: "blue" },
      { key: "rest", label: "Not in the test", value: 60, valueLabel: "60%", color: "empty" },
    ],
  },
};
