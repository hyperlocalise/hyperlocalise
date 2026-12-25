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
import { expect, fn } from "storybook/test";

import { DomainOverview } from "./domain-overview";
import { storyMetricHistory, storyRankings } from "./researching-domains.fixture";

const meta = {
  title: "Packages/Domains/Researching domains/Domain overview",
  component: DomainOverview,
  tags: ["autodocs"],
  args: {
    figures: {
      trafficLabel: "84k",
      keywordCountLabel: "12.4k",
      trackedCount: 48,
      aiMentions: 36,
    },
    snapshot: {
      ...storyRankings,
      capturedAt: "2026-09-10T00:00:00.000Z",
      organicKeywordCount: 12400,
      organicEtv: 84000,
      top10Count: 320,
      trackedCount: 48,
    },
    onRefresh: fn(),
  },
} satisfies Meta<typeof DomainOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A captured market, with the button that captures it again. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Refresh data" }));
    await expect(args.onRefresh).toHaveBeenCalledOnce();
  },
};

/** Nobody has captured the market yet. */
export const NoSnapshot: Story = { args: { snapshot: null } };

export const Refreshing: Story = { args: { isRefreshing: true } };

/** Capturing failed, so the figures from before stay. */
export const Failed: Story = { args: { failed: true } };

/** A preview domain shows sample figures with their history. */
export const Sample: Story = {
  args: {
    snapshot: null,
    sampleRankings: storyRankings,
    history: storyMetricHistory,
    onRefresh: undefined,
  },
};
