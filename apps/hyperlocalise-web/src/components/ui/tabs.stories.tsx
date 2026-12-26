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

import { layoutSpaces } from "./layout/tokens";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = [
  "activation",
  "orientation",
  "spacing",
  "height",
  "defaultValue",
  "value",
  "onValueChange",
  "variant",
  "size",
  "width",
  "truncate",
  "padding",
  "overflow",
  "disabled",
];

const meta = {
  title: "UI/Tabs",
  component: Tabs,
  subcomponents: { TabsList, TabsTrigger, TabsContent },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { activation: "manual", orientation: "horizontal", spacing: "1u", height: "content" },
  argTypes: {
    value: { control: false },
    defaultValue: { control: false },
    spacing: { control: "select", options: layoutSpaces },
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Name the list with `aria-label` when no heading says what the tabs are about. */
export const Default: Story = {
  render: (args) => (
    <Tabs {...args} defaultValue="source">
      <TabsList aria-label="Project">
        <TabsTrigger value="source">Source</TabsTrigger>
        <TabsTrigger value="review">Review</TabsTrigger>
      </TabsList>
      <TabsContent value="source">Source strings grouped by file.</TabsContent>
      <TabsContent value="review">Reviewer assignments and approvals.</TabsContent>
    </Tabs>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Review" }));
    await expect(canvas.getByRole("tabpanel")).toHaveTextContent("Reviewer assignments");
  },
};

/** The `line` variant, for the tabs of a page or a panel. */
export const Line: Story = {
  render: () => (
    <Tabs defaultValue="comments">
      <TabsList variant="line" aria-label="Job">
        <TabsTrigger value="comments">Comments</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
      </TabsList>
      <TabsContent value="comments">No comments yet.</TabsContent>
      <TabsContent value="activity">Created by the French team.</TabsContent>
    </Tabs>
  ),
};

/** `orientation="vertical"` when the names are long or there are many. */
export const Vertical: Story = {
  render: () => (
    <Tabs defaultValue="general" orientation="vertical">
      <TabsList variant="line" aria-label="Settings">
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="members">Members</TabsTrigger>
      </TabsList>
      <TabsContent value="general">The name and the languages.</TabsContent>
      <TabsContent value="members">Who can open the project.</TabsContent>
    </Tabs>
  ),
};

/** `width="fill"` shares the width between the tabs, and `truncate` cuts long names off. */
export const ListSizes: Story = {
  render: () => (
    <div className="flex max-w-xs flex-col gap-6">
      <Tabs defaultValue="comment">
        <TabsList size="small" aria-label="Small">
          <TabsTrigger value="comment">Comment</TabsTrigger>
          <TabsTrigger value="issue">Issue</TabsTrigger>
        </TabsList>
      </Tabs>
      <Tabs defaultValue="existing">
        <TabsList width="fill" aria-label="Full width">
          <TabsTrigger value="existing">Existing flag</TabsTrigger>
          <TabsTrigger value="new">New</TabsTrigger>
        </TabsList>
      </Tabs>
      <Tabs defaultValue="configuration">
        <TabsList width="fill" size="small" aria-label="Short of room">
          <TabsTrigger value="configuration" truncate>
            Configuration of this step
          </TabsTrigger>
          <TabsTrigger value="outputs" truncate>
            Outputs of this step
          </TabsTrigger>
        </TabsList>
      </Tabs>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("tablist", { name: "Small" }).offsetHeight).toBe(32);
    const full = canvas.getByRole("tablist", { name: "Full width" });
    const [first, second] = full.querySelectorAll<HTMLElement>("[role=tab]");
    await expect(Math.abs(first!.offsetWidth - second!.offsetWidth)).toBeLessThanOrEqual(1);
    const short = canvas.getByRole("tablist", { name: "Short of room" });
    await expect(short.scrollWidth).toBeLessThanOrEqual(short.clientWidth);
  },
};

/** The panel scrolls inside a parent of a fixed height, and the list stays in place. */
export const ScrollingPanel: Story = {
  render: () => (
    <div className="flex h-60 max-w-sm flex-col border border-border">
      <Tabs defaultValue="sound" height="fill" spacing="0">
        <TabsList variant="line">
          <TabsTrigger value="sound">Sound</TabsTrigger>
          <TabsTrigger value="text">Text</TabsTrigger>
        </TabsList>
        <TabsContent value="sound" spacing="2u" padding="2u" overflow="auto">
          {Array.from({ length: 12 }, (_, index) => (
            <p key={index}>Setting {index + 1}</p>
          ))}
        </TabsContent>
        <TabsContent value="text">Text settings.</TabsContent>
      </Tabs>
    </div>
  ),
  play: async ({ canvas }) => {
    const panel = canvas.getByRole("tabpanel");
    await expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight);
    await expect(panel.clientHeight).toBeLessThan(240);
  },
};
