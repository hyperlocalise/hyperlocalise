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

import { Button } from "@/components/ui/button";

import { DomainResearchEmpty } from "./domain-research-empty";

const meta = {
  title: "Packages/Domains/Researching domains/Empty state",
  component: DomainResearchEmpty,
  tags: ["autodocs"],
  args: {
    title: "No research languages yet",
    description: "This domain has no research languages.",
  },
} satisfies Meta<typeof DomainResearchEmpty>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Nothing was added yet, so the mascot invites people to start. */
export const FirstUse: Story = {
  args: {
    firstUse: true,
    title: "No linked domains yet",
    description: "Link a domain to research it.",
    action: <Button size="sm">Add a domain</Button>,
  },
};

/** Stands in for a table under figures that are already large. */
export const Compact: Story = {
  args: {
    size: "compact",
    title: "No ranking keywords in this market yet.",
    description: undefined,
  },
};
