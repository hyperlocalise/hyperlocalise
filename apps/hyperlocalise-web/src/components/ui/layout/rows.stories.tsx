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

import { Text } from "../typography";
import { Box } from "./box";
import { Cell } from "./cell.story-view";
import { Row } from "./row";
import { Rows } from "./rows";
import { layoutSpaces } from "./tokens";

const meta = {
  title: "UI/Layout/Rows",
  component: Rows,
  tags: ["autodocs"],
  args: {
    spacing: "1u",
    children: (
      <>
        <Cell>Draft</Cell>
        <Cell>Review</Cell>
        <Cell>Published</Cell>
      </>
    ),
  },
  argTypes: {
    align: { table: { disable: true } },
    children: { control: false },
    dividers: { control: "inline-radio", options: [false, true, "faint"] },
    spacing: { control: "select", options: layoutSpaces },
  },
} satisfies Meta<typeof Rows>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Even gaps between the parts of a card, a form or a page, so no part needs a margin. */
export const Default: Story = {};

/** `dividers` draws lines between items that bring their own padding. */
export const Dividers: Story = {
  render: () => (
    <Box border="standard" borderRadius="large">
      <Rows spacing="0" dividers>
        {["French", "German", "Japanese"].map((language) => (
          <Box key={language} padding="2u">
            {language}
          </Box>
        ))}
      </Rows>
    </Box>
  ),
};

/** `tagName="span"` makes it valid inside a button, a label or a paragraph. */
export const InsideButton: Story = {
  render: () => (
    <Rows tagName="section" spacing="1u">
      <ul>
        <Row tagName="li" spacing="1u" alignY="center">
          <button type="button">
            <Rows tagName="span" spacing="0.5u">
              <Text tagName="span" size="small" weight="medium">
                Homepage
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                12 strings left
              </Text>
            </Rows>
          </button>
        </Row>
      </ul>
    </Rows>
  ),
};
