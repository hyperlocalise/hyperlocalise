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
import { CheckIcon } from "@phosphor-icons/react";

import { Button } from "../button";
import { Text } from "../typography";
import { Box } from "./box";
import { Cell } from "./cell.story-view";
import { Row } from "./row";
import { Rows } from "./rows";
import { layoutSpaces } from "./tokens";

const meta = {
  title: "UI/Layout/Row",
  component: Row,
  tags: ["autodocs"],
  args: {
    spacing: "1u",
    alignY: "center",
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
    spacing: { control: "select", options: layoutSpaces },
    spacingY: { control: "select", options: layoutSpaces },
  },
} satisfies Meta<typeof Row>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Set `alignY="center"` for controls and text on one line. */
export const Default: Story = {};

/** `wrap="wrap"` moves items to the next line with the same gap. `width="content"` fits the items. */
export const Wrapping: Story = {
  render: () => (
    <Rows spacing="3u" alignX="start">
      <Row spacing="1u" wrap="wrap" width="content" alignX="start" alignY="center">
        <Cell>Inhaltsverwaltung und Übersetzungsautomatisierung</Cell>
        <Cell>Demnächst verfügbar</Cell>
        <Cell>Gestion de contenu et automatisation des traductions</Cell>
      </Row>
      <Row spacing="2u" width="content" alignX="center" alignY="center">
        <Cell>Content width</Cell>
        <Cell>Group</Cell>
      </Row>
    </Rows>
  ),
};

/** `collapseBelow` stacks the items on small screens. */
export const CollapseBelow: Story = {
  render: () => (
    <Row spacing="1.5u" alignX="spaceBetween" alignY="center" collapseBelow="medium">
      <Cell>Side by side from the medium breakpoint</Cell>
      <Cell>Stacked below it</Cell>
    </Row>
  ),
  play: async ({ canvas }) => {
    const row = canvas.getByText("Stacked below it").closest('[data-slot="row"]') as HTMLElement;
    const wide = window.matchMedia("(min-width: 768px)").matches;
    await expect(row).toHaveStyle({ flexDirection: wide ? "row" : "column" });
  },
};

/** `pushToEnd` moves the last group to the far side, and keeps it there when the row wraps. */
export const PushToEnd: Story = {
  render: () => (
    <Row spacing="1.5u" spacingY="1u" wrap="wrap" alignY="center" constrainChildren={false}>
      <Text size="small">12 languages</Text>
      <Text size="small">3 need review</Text>
      <Row spacing="1u" width="auto" pushToEnd>
        <Button size="sm" variant="outline">
          Export
        </Button>
        <Button size="sm">Add language</Button>
      </Row>
    </Row>
  ),
};

/** `width="auto"` lets a row inside a row take only the space it needs. `minWidth="0"` lets it truncate. */
export const NestedRows: Story = {
  render: () => (
    <Box maxWidth="form">
      <Row spacing="2u" alignX="spaceBetween" alignY="center">
        <Row spacing="1u" width="auto" minWidth="0" alignY="center">
          <Cell>Key</Cell>
          <Text tagName="span" size="small" lineClamp={1} data-testid="long-key">
            checkout.payment.confirmation.summary.pay_button.accessibility_label_for_screen_readers
          </Text>
        </Row>
        <Row spacing="1u" width="auto" data-testid="actions">
          <Cell>Edit</Cell>
        </Row>
      </Row>
    </Box>
  ),
  play: async ({ canvas }) => {
    const key = canvas.getByTestId("long-key");
    await expect(key.scrollWidth).toBeGreaterThan(key.clientWidth);
    await expect(canvas.getByTestId("actions").clientWidth).toBeLessThan(200);
  },
};

/** `constrainChildren={false}` is for items in a wrapping row that cut off their own text. */
export const OwnTruncation: Story = {
  render: () => (
    <Row spacing="1u" wrap="wrap" constrainChildren={false}>
      <Text tagName="span" size="small" lineClamp={1}>
        A label that stays on one line
      </Text>
      <Cell>Next to it</Cell>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("A label that stays on one line")).toHaveStyle({
      whiteSpace: "nowrap",
    });
  },
};

/** Text props on the row style everything in it, such as a status line with an icon. */
export const TextWithIcon: Story = {
  render: () => (
    <Row tagName="p" spacing="1u" alignY="center" textSize="small" textTone="subtle">
      <CheckIcon aria-hidden />
      All changes saved
    </Row>
  ),
};

export const SmallSteps: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Rows spacing="2u">
      {(["0.25u", "0.5u", "0.75u", "1u", "1.25u"] as const).map((spacing) => (
        <Row key={spacing} spacing={spacing} data-testid={spacing}>
          <Cell>{spacing}</Cell>
          <Cell>{spacing}</Cell>
        </Row>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("0.25u")).toHaveStyle({ columnGap: "2px" });
    await expect(canvas.getByTestId("0.75u")).toHaveStyle({ columnGap: "6px" });
  },
};
