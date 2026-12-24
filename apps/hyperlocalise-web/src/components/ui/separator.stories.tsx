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
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Separator } from "./separator";
import { Text } from "./typography";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["orientation", "length", "decorative"];

const meta = {
  title: "UI/Separator",
  component: Separator,
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { orientation: "horizontal" },
  argTypes: { orientation: { control: false } },
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Between two parts that follow each other. */
export const Default: Story = {
  render: (args) => (
    <Rows spacing="2u">
      <Text size="small">Source strings</Text>
      <Separator {...args} />
      <Text size="small">Translations</Text>
    </Rows>
  ),
};

/** `orientation="vertical"` between groups in a row, as tall as the row. */
export const Vertical: Story = {
  render: () => (
    <Row spacing="2u">
      <Text size="small">Draft</Text>
      <Separator orientation="vertical" />
      <Text size="small">Review</Text>
    </Row>
  ),
};

/** `length="short"` between groups of buttons in a toolbar. */
export const Short: Story = {
  render: () => (
    <Row spacing="0.5u" alignY="center">
      <Text size="small">Bold</Text>
      <Separator orientation="vertical" length="short" />
      <Text size="small">Link</Text>
    </Row>
  ),
};
