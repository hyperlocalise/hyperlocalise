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
import { Box } from "./layout/box";

const meta = {
  title: "UI/Description List",
  component: DescriptionList,
  decorators: [
    (Story) => (
      <Box maxWidth="form" padding="3u">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof DescriptionList>;

export default meta;
type Story = StoryObj;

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

export const Inline: Story = {
  render: () => (
    <DescriptionList>
      <Items />
    </DescriptionList>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("term")).toHaveLength(3);
    await expect(canvas.getAllByRole("definition")).toHaveLength(3);
  },
};

export const Stacked: Story = {
  render: () => (
    <DescriptionList layout="stacked" columns={3} frame="outline">
      <Items />
    </DescriptionList>
  ),
};

export const Spread: Story = {
  render: () => (
    <DescriptionList layout="spread" divided frame="muted" labelTone="content">
      <Items />
    </DescriptionList>
  ),
};
