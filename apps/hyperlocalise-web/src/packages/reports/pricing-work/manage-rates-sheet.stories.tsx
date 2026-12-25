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

import { createReportsSettings } from "@/packages/reports/filtering-reports/report-settings.fixture";
import {
  loadedReport,
  loadingReport,
} from "@/packages/reports/showing-figures/report-read.fixture";

import { ManageRatesSheet } from "./manage-rates-sheet";
import { reportsRateCards } from "./pricing-work.fixture";

const meta = {
  title: "Packages/Reports/Pricing work/Manage Rates Sheet",
  component: ManageRatesSheet,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    cards: loadedReport({ rateCards: reportsRateCards }),
    settings: createReportsSettings(),
    cardName: reportsRateCards[0]!.name,
    onCardChange: () => undefined,
    onSave: (card) => Promise.resolve({ name: card.name }),
    onClose: () => undefined,
  },
} satisfies Meta<typeof ManageRatesSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What people are paid, a line per language and step. */
export const Default: Story = {};

/** People who can't manage rates only read them. */
export const ReadOnly: Story = { args: { settings: createReportsSettings({ canManage: false }) } };

/** The rate cards are loading. */
export const Loading: Story = { args: { cards: loadingReport } };
