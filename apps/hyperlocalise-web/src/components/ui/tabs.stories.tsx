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

import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

const meta = {
  title: "UI/Tabs",
  component: Tabs,
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-2xl flex-col gap-8 p-6">
      <Tabs defaultValue="source">
        <TabsList variant="default">
          <TabsTrigger value="source">Source</TabsTrigger>
          <TabsTrigger value="review">Review</TabsTrigger>
        </TabsList>
        <TabsContent value="source">Source strings grouped by file.</TabsContent>
        <TabsContent value="review">Reviewer assignments and approvals.</TabsContent>
      </Tabs>
      <Tabs defaultValue="line" orientation="vertical">
        <TabsList variant="line">
          <TabsTrigger value="line">Line</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="line">Line variant with vertical orientation.</TabsContent>
      </Tabs>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Source")).toBeInTheDocument();
  },
};

export const ListSizes: Story = {
  render: () => (
    <div className="flex max-w-xs flex-col gap-6 p-6">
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
