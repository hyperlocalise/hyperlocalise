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

import { SegmentedControl, SegmentedControlItem } from "./segmented-control";

const meta = {
  title: "UI/Segmented Control",
  component: SegmentedControl,
  args: { children: null },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-6 p-6">
      {(["default", "compact", "xs"] as const).map((size) => (
        <SegmentedControl key={size} aria-label={`Unit ${size}`} size={size} defaultValue="words">
          <SegmentedControlItem value="words">Words</SegmentedControlItem>
          <SegmentedControlItem value="strings">Strings</SegmentedControlItem>
          <SegmentedControlItem value="files" disabled>
            Files
          </SegmentedControlItem>
        </SegmentedControl>
      ))}
      <SegmentedControl aria-label="Layout" size="compact" defaultValue="list">
        <SegmentedControlItem value="list" aria-label="List">
          <ListIcon />
        </SegmentedControlItem>
        <SegmentedControlItem value="grid" aria-label="Grid">
          <CirclesFourIcon />
        </SegmentedControlItem>
      </SegmentedControl>
      <SegmentedControl aria-label="Status" variant="pill" size="compact" defaultValue="open">
        <SegmentedControlItem value="open">Open</SegmentedControlItem>
        <SegmentedControlItem value="resolved">Resolved</SegmentedControlItem>
        <SegmentedControlItem value="all">All</SegmentedControlItem>
      </SegmentedControl>
      <SegmentedControl aria-label="Format" variant="outline" defaultValue="csv">
        <SegmentedControlItem value="csv">CSV</SegmentedControlItem>
        <SegmentedControlItem value="xliff">XLIFF</SegmentedControlItem>
      </SegmentedControl>
      <SegmentedControl aria-label="Disabled" disabled defaultValue="on">
        <SegmentedControlItem value="on">On</SegmentedControlItem>
        <SegmentedControlItem value="off">Off</SegmentedControlItem>
      </SegmentedControl>
    </div>
  ),
  play: async ({ canvas }) => {
    const grid = canvas.getByRole("radio", { name: "Grid" });
    await userEvent.click(grid);
    await expect(grid).toBeChecked();
    await expect(canvas.getByRole("radio", { name: "List" })).not.toBeChecked();
  },
};

/** Options wrap instead of running out of a narrow panel. */
export const Narrow: Story = {
  render: () => (
    <div className="w-48 p-4">
      <SegmentedControl aria-label="View" defaultValue="source">
        <SegmentedControlItem value="source">Source</SegmentedControlItem>
        <SegmentedControlItem value="translation">Translation</SegmentedControlItem>
        <SegmentedControlItem value="both">Both</SegmentedControlItem>
      </SegmentedControl>
    </div>
  ),
};
