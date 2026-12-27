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

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";

import { ResourceIdentity } from "./resource-identity";

const meta = {
  title: "Packages/Projects/Choosing project icons/Resource Identity",
  component: ResourceIdentity,
  tags: ["autodocs"],
  argTypes: {
    name: { control: "text" },
    description: { control: "text" },
    children: { control: false },
  },
  args: { id: "glossary-42", kind: "glossary", name: "Product terms" },
} satisfies Meta<typeof ResourceIdentity>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `id` picks the color, so a resource always looks the same. */
export const Default: Story = {};

/** The description is one line. */
export const WithDescription: Story = {
  args: { description: "Names of features and plans, approved by marketing" },
};

/** Each kind has its own icon. */
export const Kinds: Story = {
  render: () => (
    <Rows spacing="2u">
      <ResourceIdentity id="1" kind="glossary" name="Product terms" />
      <ResourceIdentity id="2" kind="memory" name="Website 2026" />
      <ResourceIdentity id="3" kind="guideline" name="Tone of voice" />
      <ResourceIdentity id="4" kind="dictionary" name="Names we never translate" />
    </Rows>
  ),
};

/** A glossary has an icon people pick, in place of the icon of its kind. */
export const OwnIcon: Story = {
  args: { icon: { type: "icon", name: "rocket", color: "mint" } },
};

/** Long text is cut off, and the tooltip shows the whole description. */
export const LongText: Story = {
  tags: ["!autodocs"],
  args: {
    name: "Terms for checkout, payments, refunds and everything that comes after an order ".repeat(
      3,
    ),
    description:
      "Checked by the legal team in every country we sell to, last in the autumn. ".repeat(4),
  },
  render: (args) => (
    <Box display="grid" padding="1u">
      <ResourceIdentity {...args} />
    </Box>
  ),
};
