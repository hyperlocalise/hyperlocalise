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

import { HyperlabTable, HyperlabTableCell, HyperlabTableRow } from "./table";

const meta = {
  title: "Packages/Hyperlab/Showing pages/HyperlabTable",
  component: HyperlabTable,
  tags: ["autodocs"],
  args: {
    headers: ["Name", "Used by"],
    children: (
      <>
        <HyperlabTableRow>
          <HyperlabTableCell>Visitors in Japan</HyperlabTableCell>
          <HyperlabTableCell>2 experiments</HyperlabTableCell>
        </HyperlabTableRow>
        <HyperlabTableRow flash>
          <HyperlabTableCell>Paid plans</HyperlabTableCell>
          <HyperlabTableCell>1 experiment</HyperlabTableCell>
        </HyperlabTableRow>
      </>
    ),
  },
} satisfies Meta<typeof HyperlabTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The second row was just added. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("row")).toHaveLength(3);
  },
};
