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

import { reportsToday } from "@/packages/reports/filtering-reports/report-settings.fixture";
import { failedDownload } from "@/packages/reports/showing-figures/report-read.fixture";

import { QuoteDialog } from "./quote-dialog";
import { reportsCostEstimate } from "./pricing-work.fixture";

const meta = {
  title: "Packages/Reports/Pricing work/Quote Dialog",
  component: QuoteDialog,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    sender: { name: "Acme", flagUrl: () => null },
    estimate: { ...reportsCostEstimate, unit: "words" },
    today: reportsToday,
    onDownload: failedDownload,
    onClose: () => undefined,
  },
} satisfies Meta<typeof QuoteDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Turns a cost estimate into a quote to send, and says first what its total leaves out. Downloading fails here, to show how that looks.
 */
export const Default: Story = {};

/** An estimate with an exact price for all of its work needs no warning. */
export const Exact: Story = {
  args: {
    estimate: {
      ...reportsCostEstimate,
      unit: "words",
      rows: reportsCostEstimate.rows.filter((row) => row.pricing === "rate"),
      totals: { ...reportsCostEstimate.totals, unpricedUnits: 0, incomplete: false },
    },
  },
};
