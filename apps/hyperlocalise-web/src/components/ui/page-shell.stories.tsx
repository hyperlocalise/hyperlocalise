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

import { Box } from "./layout/box";
import { PageHeader } from "./page-header";
import { PageShell } from "./page-shell";
import { Text } from "./typography";

const meta = {
  title: "UI/Page Shell",
  component: PageShell,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    children: (
      <>
        <PageHeader title="Glossaries" titleVisibility="visible" />
        <Box border="standard" borderRadius="large" padding="2u">
          <Text>12 glossaries</Text>
        </Box>
        <Box border="standard" borderRadius="large" padding="2u">
          <Text>3 shared with you</Text>
        </Box>
      </>
    ),
    spacing: "2u",
  },
  argTypes: {
    layout: { control: "inline-radio", options: ["full", "column", "panes"] },
    children: { control: false },
  },
} satisfies Meta<typeof PageShell>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Put a `PageHeader` first, then the parts of the page. */
export const Default: Story = {};

/** `column` stops at 1024px, for one long form. */
export const Column: Story = { args: { layout: "column" } };

/** `panes` fills the content area to its edges, and each pane scrolls by itself. */
export const Panes: Story = {
  args: {
    layout: "panes",
    children: (
      <Box display="flex" minHeight="0" flexSize="grow">
        <Box flexSize="fill" overflow="scrollY" padding="3u">
          <Text>The form</Text>
        </Box>
        <Box flexSize="fixed" overflow="scrollY" padding="3u" background="faint">
          <Text>The assistant</Text>
        </Box>
      </Box>
    ),
  },
  parameters: { layout: "fullscreen" },
  decorators: [
    // The padding of the app's content area.
    (Story) => (
      <div className="flex h-80 flex-col px-4 py-4 sm:px-6 lg:px-8">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    const page = canvas.getByRole("main");
    await expect(page.getBoundingClientRect().width).toBe(
      canvasElement.ownerDocument.documentElement.clientWidth,
    );
  },
};

/** `3u` for a page of large cards. */
export const Spacious: Story = { args: { spacing: "3u" } };
