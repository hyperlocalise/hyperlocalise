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
import { CirclesFourIcon, ListIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent } from "storybook/test";

import { Rows } from "./layout/rows";
import { SegmentedControl, SegmentedControlItem } from "./segmented-control";

const meta = {
  title: "UI/Segmented Control",
  component: SegmentedControl,
  tags: ["autodocs"],
  args: {
    "aria-label": "Unit",
    variant: "tray",
    size: "default",
    disabled: false,
    children: null,
  },
  argTypes: {
    value: { control: false },
    defaultValue: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Switches a view or a setting at once. Keep the options to a word or two each. */
export const Default: Story = {
  render: (args) => (
    <SegmentedControl {...args} defaultValue="words">
      <SegmentedControlItem value="words">Words</SegmentedControlItem>
      <SegmentedControlItem value="strings">Strings</SegmentedControlItem>
      <SegmentedControlItem value="files" disabled>
        Files
      </SegmentedControlItem>
    </SegmentedControl>
  ),
  play: async ({ canvas }) => {
    const strings = canvas.getByRole("radio", { name: "Strings" });
    await userEvent.click(strings);
    await expect(strings).toBeChecked();
    await expect(canvas.getByRole("radio", { name: "Words" })).not.toBeChecked();
  },
};

/** `tray` is the usual look, `pill` is for the views above a list, and `outline` is for a form. */
export const Variants: Story = {
  render: () => (
    <Rows spacing="2u">
      {(["tray", "pill", "outline"] as const).map((variant) => (
        <SegmentedControl key={variant} aria-label={variant} variant={variant} defaultValue="open">
          <SegmentedControlItem value="open">Open</SegmentedControlItem>
          <SegmentedControlItem value="resolved">Resolved</SegmentedControlItem>
          <SegmentedControlItem value="all">All</SegmentedControlItem>
        </SegmentedControl>
      ))}
    </Rows>
  ),
};

/** `compact` and `xs` are for toolbars and panel headers. */
export const Sizes: Story = {
  render: () => (
    <Rows spacing="2u">
      {(["default", "compact", "xs"] as const).map((size) => (
        <SegmentedControl key={size} aria-label={size} size={size} defaultValue="words">
          <SegmentedControlItem value="words">Words</SegmentedControlItem>
          <SegmentedControlItem value="strings">Strings</SegmentedControlItem>
        </SegmentedControl>
      ))}
    </Rows>
  ),
};

/** Only for icons people know. Each option needs an `aria-label`. */
export const Icons: Story = {
  render: () => (
    <SegmentedControl aria-label="Layout" size="compact" defaultValue="list">
      <SegmentedControlItem value="list" aria-label="List">
        <ListIcon />
      </SegmentedControlItem>
      <SegmentedControlItem value="grid" aria-label="Grid">
        <CirclesFourIcon />
      </SegmentedControlItem>
    </SegmentedControl>
  ),
  play: async ({ canvas }) => {
    const grid = canvas.getByRole("radio", { name: "Grid" });
    await userEvent.click(grid);
    await expect(grid).toBeChecked();
  },
};

/** Options wrap instead of running out of a narrow panel. */
export const Narrow: Story = {
  render: () => (
    <div className="w-48">
      <SegmentedControl aria-label="View" defaultValue="source">
        <SegmentedControlItem value="source">Source</SegmentedControlItem>
        <SegmentedControlItem value="translation">Translation</SegmentedControlItem>
        <SegmentedControlItem value="both">Both</SegmentedControlItem>
      </SegmentedControl>
    </div>
  ),
};
