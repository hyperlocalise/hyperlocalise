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
import { expect } from "storybook/test";

import { Box } from "./layout/box";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./resizable";

// The library documents many more props. These are the ones we use.
const COMMON_PROPS = [
  "orientation",
  "disabled",
  "defaultSize",
  "minSize",
  "maxSize",
  "collapsible",
  "collapsedSize",
  "withHandle",
  "hideBelow",
];

const meta = {
  title: "UI/Resizable",
  component: ResizablePanelGroup,
  subcomponents: { ResizablePanel, ResizableHandle },
  tags: ["autodocs"],
  args: { orientation: "horizontal", disabled: false },
  parameters: {
    controls: { include: COMMON_PROPS },
    docs: { controls: { include: COMMON_PROPS } },
  },
} satisfies Meta<typeof ResizablePanelGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Drag the line, or focus it and use the arrow keys. `defaultSize` is a share of the group. */
export const Default: Story = {
  render: (args) => (
    <div className="h-64 max-w-2xl rounded-2xl border">
      <ResizablePanelGroup {...args}>
        <ResizablePanel defaultSize="35%" minSize="20%">
          <Box padding="2u">Source strings</Box>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="65%" minSize="20%">
          <Box padding="2u">Translation editor</Box>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const handle = canvas.getByRole("separator");
    const before = Number(handle.getAttribute("aria-valuenow"));
    await userEvent.tab();
    await expect(handle).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(Number(handle.getAttribute("aria-valuenow"))).not.toBe(before);
  },
};

/** `orientation="vertical"` stacks the panels, with a line to drag up and down. */
export const Vertical: Story = {
  args: { orientation: "vertical" },
  render: (args) => (
    <div className="h-64 max-w-2xl rounded-2xl border">
      <ResizablePanelGroup {...args}>
        <ResizablePanel defaultSize="60%" minSize="20%">
          <Box padding="2u">Translation editor</Box>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="40%" minSize="20%">
          <Box padding="2u">Preview</Box>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
  play: async ({ canvas }) => {
    const line = canvas.getByRole("separator").getBoundingClientRect();
    await expect(line.height).toBe(1);
    await expect(line.width).toBeGreaterThan(100);
  },
};
