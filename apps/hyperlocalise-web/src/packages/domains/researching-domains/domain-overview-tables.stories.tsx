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
import { expect, userEvent, within } from "storybook/test";

import { DomainOverviewTables } from "./domain-overview-tables";
import { storyRankings } from "./researching-domains.fixture";

const meta = {
  title: "Packages/Domains/Researching domains/Overview tables",
  component: DomainOverviewTables,
  args: {
    overview: storyRankings,
  },
} satisfies Meta<typeof DomainOverviewTables>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Keywords: Story = {};

export const Pages: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("tab", { name: "Pages" }));
    await expect(await canvas.findByRole("table", { name: "Pages" })).toBeVisible();
  },
};

export const NoKeywords: Story = {
  args: { overview: { ...storyRankings, topKeywords: [] } },
};
