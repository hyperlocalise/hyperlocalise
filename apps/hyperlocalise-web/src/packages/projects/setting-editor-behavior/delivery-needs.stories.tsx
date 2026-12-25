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

import { Rows } from "@/components/ui/layout/rows";

import { DeliveryNeeds } from "./delivery-needs";

const meta = {
  title: "Packages/Projects/Setting editor behavior/What delivery needs",
  component: DeliveryNeeds,
  args: {
    requirement: "two_reviews",
  },
} satisfies Meta<typeof DeliveryNeeds>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Rows spacing="1u">
      <DeliveryNeeds requirement="any" />
      <DeliveryNeeds requirement="approved" />
      <DeliveryNeeds requirement="one_review" />
      <DeliveryNeeds requirement="two_reviews" />
    </Rows>
  ),
};
