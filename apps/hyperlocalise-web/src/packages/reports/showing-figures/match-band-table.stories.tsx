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

import { MatchBandTable } from "./match-band-table";

type Row = { name: string; bands: { repetition: number; "100": number; new: number } };

const rows: Row[] = [
  { name: "Web app", bands: { repetition: 1_400, "100": 600, new: 3_200 } },
  { name: "Help centre", bands: { repetition: 1_000, "100": 300, new: 2_100 } },
];

const meta = {
  title: "Packages/Reports/Showing figures/Match Band Table",
  component: MatchBandTable<Row>,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    label: "Words by project",
    rows,
    rowKey: (row) => row.name,
    leading: [{ key: "project", header: "Project", cell: (row) => row.name }],
    trailing: [
      {
        key: "total",
        header: "Total",
        numeric: true,
        cell: (row) => Object.values(row.bands).reduce((sum, words) => sum + words, 0),
      },
    ],
    bands: ["repetition", "100", "new"],
  },
} satisfies Meta<typeof MatchBandTable<Row>>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Words in each match band, a row per project. */
export const ByProject: Story = {};

/** A total row under the projects. */
export const WithTotals: Story = {
  args: { totals: { bands: { repetition: 2_400, "100": 900, new: 5_300 }, trailing: [8_600] } },
};

/** What each band is paid, above the rows. */
export const WithRates: Story = {
  args: { beforeRows: { label: "Rate", bands: { repetition: "10%", "100": "30%", new: "100%" } } },
};
