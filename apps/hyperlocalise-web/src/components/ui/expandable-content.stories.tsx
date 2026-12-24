"use client";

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

import { ExpandableContent } from "./expandable-content";
import { Box } from "./layout/box";
import { Text } from "./typography";

const line = "Address the reader informally in German and formally in French and Japanese.";

const meta = {
  title: "UI/Expandable Content",
  component: ExpandableContent,
  tags: ["autodocs"],
  render: (args) => (
    <Box maxWidth="form">
      <ExpandableContent {...args} />
    </Box>
  ),
} satisfies Meta<typeof ExpandableContent>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first twelve lines show, with Show more over the faded edge. */
export const Default: Story = {
  args: { children: Array.from({ length: 20 }, (_, index) => <Text key={index}>{line}</Text>) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Show more" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Show less" }));
    await expect(await canvas.findByRole("button", { name: "Show more" })).toBeInTheDocument();
  },
};

/** A text that fits has no button. */
export const ShortText: Story = {
  args: { children: <Text>{line}</Text> },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};
