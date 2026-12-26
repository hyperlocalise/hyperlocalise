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

import { DescriptionItem, DescriptionList } from "./description-list";
import { Kbd } from "./kbd";
import { Box } from "./layout/box";

function Items() {
  return (
    <>
      <DescriptionItem label="Source language">English (United States)</DescriptionItem>
      <DescriptionItem label="Words" numeric>
        12,480
      </DescriptionItem>
      <DescriptionItem label="File" mono>
        apps/storefront/src/locales/checkout/payment-methods/en-US.json
      </DescriptionItem>
    </>
  );
}

const meta = {
  title: "UI/Description List",
  component: DescriptionList,
  subcomponents: { DescriptionItem },
  tags: ["autodocs"],
  args: { layout: "inline", labelWidth: "content", frame: "none", labelTone: "subtle" },
  argTypes: { children: { control: false } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof DescriptionList>;

export default meta;
type Story = StoryObj<typeof DescriptionList>;

/** Labels beside their values, and above them on narrow screens. */
export const Default: Story = {
  render: (args) => (
    <DescriptionList {...args}>
      <Items />
    </DescriptionList>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("term")).toHaveLength(3);
    await expect(canvas.getAllByRole("definition")).toHaveLength(3);
  },
};

/** `divided` puts a line between items, for facts that people look up one at a time. */
export const Divided: Story = {
  args: { divided: true, labelWidth: "narrow" },
  render: (args) => (
    <DescriptionList {...args}>
      <Items />
    </DescriptionList>
  ),
};

/** `stacked` puts each label above its value, for a few short facts in columns. */
export const Stacked: Story = {
  render: () => (
    <DescriptionList layout="stacked" columns={3} frame="muted">
      <DescriptionItem label="New" numeric>
        128
      </DescriptionItem>
      <DescriptionItem label="Updated" numeric>
        42
      </DescriptionItem>
      <DescriptionItem label="Skipped" numeric>
        3
      </DescriptionItem>
    </DescriptionList>
  ),
};

/** `spread` puts the value at the end. Use `labelTone="content"` when people read labels first. */
export const Spread: Story = {
  render: () => (
    <DescriptionList layout="spread" divided labelTone="content">
      <DescriptionItem label="Save">
        <Kbd>S</Kbd>
      </DescriptionItem>
      <DescriptionItem label="Undo">
        <Kbd>Z</Kbd>
      </DescriptionItem>
    </DescriptionList>
  ),
};
