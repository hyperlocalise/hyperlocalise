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

const meta = {
  title: "App/Domains/Overview Tables",
  component: DomainOverviewTables,
  args: {
    overview: {
      market: {
        id: "france-fr",
        label: "French (France)",
        location: "France",
        language: "French",
        locationCode: 2250,
      },
      capturedAt: "2026-09-10T00:00:00.000Z",
      organicKeywordCount: 12400,
      organicEtv: 84000,
      top10Count: 320,
      trackedCount: 48,
      improvedCount: 12,
      declinedCount: 6,
      unchangedCount: 28,
      unrankedCount: 2,
      topKeywords: [
        { keyword: "traduction automatique", position: 3, volume: 8100, etv: 1420.4 },
        { keyword: "logiciel de traduction", position: 8, volume: 5400, etv: 610.2 },
        {
          keyword: "meilleur logiciel de gestion de traduction pour les équipes de localisation",
          volume: 720,
          etv: 0,
        },
      ],
      topPages: [
        { page: "https://hyperlocalise.com/fr", keywordCount: 1840, etv: 32100 },
        { page: "https://hyperlocalise.com/fr/product", keywordCount: 912, etv: 12480 },
        {
          page: "https://hyperlocalise.com/fr/blog/comment-choisir-un-logiciel-de-gestion-de-traduction",
          keywordCount: 64,
          etv: 310,
        },
      ],
    },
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
  args: { overview: { ...meta.args.overview, topKeywords: [] } },
};
