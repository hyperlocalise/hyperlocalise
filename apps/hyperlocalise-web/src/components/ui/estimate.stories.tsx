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
import { expect } from "storybook/test";

import { Estimate, NumberSource } from "./estimate";
import { Stat, StatGroup } from "./stat";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "./table";

const meta = {
  title: "UI/Estimate",
  component: Estimate,
  subcomponents: { NumberSource },
  tags: ["autodocs"],
  args: { value: 787, precision: "rough" },
} satisfies Meta<typeof Estimate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "about 790" })).toBeVisible();
  },
};

/** Money keeps its cents, because it has to match the quote. */
export const Money: Story = {
  args: { value: 1514.58, precision: "exact", format: { style: "currency", currency: "USD" } },
};

/** `NumberSource` under a figure says who estimated it. The figure beside it was measured. */
export const InAFigure: Story = {
  render: () => (
    <StatGroup>
      <Stat
        label="Traffic"
        value={<Estimate value={84213} format={{ notation: "compact" }} />}
        detail={<NumberSource kind="estimated">Estimated by DataForSEO</NumberSource>}
      />
      <Stat label="Top-10 rankings" value="320" />
    </StatGroup>
  ),
};

/** The sign is on every estimate in a row, and the source is named once, under the table. */
export const InATable: Story = {
  render: () => (
    <div className="grid gap-2">
      <Table aria-label="Keywords" frame="outline">
        <TableHeader>
          <TableRow>
            <TableHead>Keyword</TableHead>
            <TableHead numeric>Position</TableHead>
            <TableHead numeric>Volume</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableRowHeader>traduction automatique</TableRowHeader>
            <TableCell numeric>3</TableCell>
            <TableCell numeric>
              <Estimate value={8100} precision="exact" />
            </TableCell>
          </TableRow>
          <TableRow>
            <TableRowHeader>logiciel de traduction</TableRowHeader>
            <TableCell numeric>8</TableCell>
            <TableCell numeric>
              <Estimate value={14800} precision="exact" />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <NumberSource kind="estimated">Estimated by DataForSEO</NumberSource>
    </div>
  ),
};

/** For a group where every number was counted. */
export const Measured: Story = {
  render: () => <NumberSource kind="measured">Measured by Google Search Console</NumberSource>,
};
