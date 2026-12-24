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
  argTypes: { children: { control: false } },
} satisfies Meta<typeof PageShell>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Put a `PageHeader` first, then the parts of the page. */
export const Default: Story = {};

/** `3u` for a page of large cards. */
export const Spacious: Story = { args: { spacing: "3u" } };
