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
import { Column } from "./column";
import { Columns } from "./columns";
import { Row } from "./row";
import { Rows } from "./rows";
import { layoutSpaces } from "./tokens";

const meta = {
  title: "UI/Layout/Columns",
  component: Columns,
  subcomponents: { Column },
  tags: ["autodocs"],
  args: {
    spacing: "2u",
    children: (
      <>
        <Column width="1/3">
          <Cell>1/3</Cell>
        </Column>
        <Column width="2/3">
          <Cell>2/3</Cell>
        </Column>
      </>
    ),
  },
  argTypes: {
    align: { table: { disable: true } },
    children: { control: false },
    spacing: { control: "select", options: layoutSpaces },
  },
} satisfies Meta<typeof Columns>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Fractions share the row, and the gap is taken off for you. */
export const Default: Story = {};

/** `content` keeps its own size, and `fluid` takes what is left. */
export const FluidAndContent: Story = {
  render: () => (
    <Columns spacing="1u">
      <Column width="content">
        <Cell>content</Cell>
      </Column>
      <Column width="fluid">
        <Cell>fluid</Cell>
      </Column>
    </Columns>
  ),
};

/** `collapseBelow` stacks the columns on small screens. */
export const CollapseBelow: Story = { args: { collapseBelow: "medium" } };

/**
 * A `Column` with a length lines up labels from row to row. With `minWidth` in a row that wraps, the
 * items after it move down when it would get too narrow. `maxWidth` stops it from filling a wide row.
 */
export const ColumnLengths: Story = {
  render: () => (
    <Rows spacing="1u">
      {["Viewport", "Text"].map((label) => (
        <Row key={label} spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Column width="4rem" alignY="center" textSize="xsmall" textTone="subtle">
            {label}
          </Column>
          <Column minWidth="12rem">
            <Cell>At least 12rem wide</Cell>
          </Column>
          <Cell>Moves down when space runs out</Cell>
        </Row>
      ))}
    </Rows>
  ),
};

export const FractionalSpacing: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Rows spacing="2u">
      <Columns spacing="0">
        <Column width="1/2">
          <Cell>One half</Cell>
        </Column>
        <Column width="1/2">
          <Cell>One half</Cell>
        </Column>
      </Columns>
      <Columns spacing="1.5u">
        <Column width="1/3">
          <Cell>One third</Cell>
        </Column>
        <Column width="2/3">
          <Cell>Two thirds</Cell>
        </Column>
      </Columns>
      <div className="[--spacing:0.5rem]">
        <Columns spacing="1.5u">
          <Column width="1/3">
            <Cell>One third</Cell>
          </Column>
          <Column width="2/3">
            <Cell>Two thirds</Cell>
          </Column>
        </Columns>
      </div>
    </Rows>
  ),
};
