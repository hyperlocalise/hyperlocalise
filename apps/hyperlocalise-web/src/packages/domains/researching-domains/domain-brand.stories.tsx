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

import { DomainBrand } from "./domain-brand";
import { storyCompetitors, storyEngineMentions } from "./researching-domains.fixture";

const meta = {
  title: "Packages/Domains/Researching domains/Domain brand",
  component: DomainBrand,
  tags: ["autodocs"],
  args: {
    engineMentions: storyEngineMentions,
    competitors: storyCompetitors,
  },
} satisfies Meta<typeof DomainBrand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoCompetitors: Story = { args: { competitors: [] } };

/** Without figures it says so, because 0% would be a claim. */
export const NotMeasured: Story = { args: { engineMentions: null, competitors: [] } };
