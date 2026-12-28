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
import { Rows } from "./layout/rows";
import { LoadingFields, LoadingRows, LoadingText, LoadingValue } from "./loading-shapes";
import { Text } from "./typography";

const meta = {
  title: "UI/Loading shapes",
  component: LoadingRows,
  tags: ["autodocs"],
  args: { label: "Loading members…" },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof LoadingRows>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A list with one line in each row. The words are only for screen readers. */
export const ListRows: Story = {
  args: { icon: true, value: true, frame: "outline" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Loading members…");
  },
};

/** A name with a line under it, such as people or jobs. */
export const TwoLines: Story = {
  args: { density: "two-lines", icon: true, value: true, frame: "outline" },
};

/** The options of a menu, or a list of ticks. */
export const Options: Story = { args: { density: "compact", icon: true, rows: 5 } };

/** A guide, a description or a comment. */
export const TextLines: Story = { render: () => <LoadingText label="Loading style guide…" /> };

/** A form, or one entry in a side panel. */
export const Fields: Story = { render: () => <LoadingFields label="Loading entry…" /> };

/** One value in a line. The line keeps its height. */
export const Value: Story = {
  render: () => (
    <Rows spacing="1u">
      <Text size="small" tone="subtle">
        <LoadingValue label="Loading files…" />
      </Text>
      <Text size="small" tone="subtle">
        24 files
      </Text>
    </Rows>
  ),
};
