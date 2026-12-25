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

import { Box } from "./layout/box";
import { Sparkline } from "./sparkline";

const WORDS = [820, 1240, 980, 1610, 1430, 0, 1890];
const LABELS = WORDS.map((words, index) => `Dec ${index + 1}: ${words} words`);

const meta = {
  title: "UI/Sparkline",
  component: Sparkline,
  tags: ["autodocs"],
  args: {
    values: WORDS,
    shape: "line",
    baseline: "zero",
    tone: "primary",
    size: "medium",
    label: "Words translated",
    pointLabels: LABELS,
  },
  argTypes: {
    values: { control: false },
    label: { control: "text" },
    pointLabels: { control: false },
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Sparkline>;

export default meta;
type Story = StoryObj<typeof Sparkline>;

/** With `label` and `pointLabels`, a pointer or the arrow keys can move through the points. */
export const Default: Story = {};

/**
 * `bars` for a few separate counts, such as one for each day. They start at 0, so the day without
 * words has no bar, and the newest is strongest. `ends` says which dates they cover.
 */
export const Bars: Story = { args: { shape: "bars", ends: ["Dec 1", "Dec 7"] } };

/** `critical` and `warning` are for figures that are bad news themselves, such as errors. */
export const Status: Story = {
  args: {
    shape: "bars",
    tone: "critical",
    values: [14, 9, 11, 4, 2],
    label: "Errors",
    pointLabels: ["Dec 1: 14", "Dec 2: 9", "Dec 3: 11", "Dec 4: 4", "Dec 5: 2"],
    ends: ["Dec 1", "Dec 5"],
  },
};

/** `baseline="fit"` zooms in on a figure that is never near zero. */
export const Fit: Story = {
  args: {
    values: [96, 97, 97, 95, 98],
    baseline: "fit",
    label: "Quality score",
    pointLabels: ["96%", "97%", "97%", "95%", "98%"],
  },
};

/** Without labels it is decoration beside a figure that says the same, and screen readers skip it. */
export const Decorative: Story = {
  args: { label: undefined, pointLabels: undefined, size: "small" },
};
