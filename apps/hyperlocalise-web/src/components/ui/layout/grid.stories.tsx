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

import { Cell } from "./cell.story-view";
import { Grid } from "./grid";
import { Rows } from "./rows";
import { layoutSpaces } from "./tokens";

const meta = {
  title: "UI/Layout/Grid",
  component: Grid,
  tags: ["autodocs"],
  args: {
    columns: 3,
    spacing: "1u",
    children: ["French", "German", "Japanese", "Korean", "Spanish", "Vietnamese"].map(
      (language) => <Cell key={language}>{language}</Cell>,
    ),
  },
  argTypes: {
    children: { control: false },
    columns: { control: "inline-radio", options: [1, 2, 3, 4, 5, 6] },
    spacing: { control: "select", options: layoutSpaces },
    spacingX: { control: "select", options: layoutSpaces },
    spacingY: { control: "select", options: layoutSpaces },
  },
} satisfies Meta<typeof Grid>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Equal columns, for cards and tiles. */
export const Default: Story = {};

/** Fewer columns on small screens. */
export const ResponsiveColumns: Story = {
  render: () => (
    <Grid columns={{ base: 1, small: 2, medium: 3, large: 4 }} spacing="1u">
      <Cell>Grid 1</Cell>
      <Cell>Grid 2</Cell>
      <Cell>Grid 3</Cell>
      <Cell>Grid 4</Cell>
      <Cell>Grid 5</Cell>
    </Grid>
  ),
};

/** A list sets each width: a length, a share, `fill` for what is left or `auto` for the content. */
export const ColumnWidths: Story = {
  render: () => (
    <Rows spacing="2u">
      <Grid columns={{ base: 1, small: ["10rem", "fill", "auto"] }} spacing="1u" alignY="center">
        <Cell>10rem</Cell>
        <Cell>fill</Cell>
        <Cell>auto</Cell>
      </Grid>
      <Grid columns={{ base: 1, large: ["2fr", { min: "14rem", max: "1fr" }] }} spacing="1u">
        <Cell>2fr</Cell>
        <Cell>14rem to 1fr</Cell>
      </Grid>
    </Rows>
  ),
};

/** `spacingX` and `spacingY` set the gaps apart. */
export const Spacing: Story = {
  render: () => (
    <Rows spacing="3u">
      <Grid columns={3} spacing="0.5u">
        <Cell>0.5u</Cell>
        <Cell>0.5u</Cell>
        <Cell>0.5u</Cell>
      </Grid>
      <Grid columns={3} spacing="2u">
        <Cell>2u</Cell>
        <Cell>2u</Cell>
        <Cell>2u</Cell>
      </Grid>
      <Grid columns={3} spacingX="3u" spacingY="1u">
        <Cell>X 3u / Y 1u</Cell>
        <Cell>X 3u / Y 1u</Cell>
        <Cell>X 3u / Y 1u</Cell>
      </Grid>
    </Rows>
  ),
};
