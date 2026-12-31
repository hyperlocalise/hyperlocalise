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

import { Row } from "@/components/ui/layout/row";

import { DomainTile } from "./domain-tile";

const meta = {
  title: "Packages/Domains/Tracking domains/Domain tile",
  component: DomainTile,
  args: { domainKey: "acme.com" },
} satisfies Meta<typeof DomainTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Each domain keeps its color, and `www.` doesn't count. */
export const Several: Story = {
  render: () => (
    <Row spacing="1u" width="auto">
      {["acme.com", "www.shop.example.com", "日本.jp", "docs.example.org"].map((domainKey) => (
        <DomainTile key={domainKey} domainKey={domainKey} large />
      ))}
    </Row>
  ),
};
