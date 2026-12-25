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

import { PostEditBandsTable } from "./post-edit-bands-table";

const meta = {
  title: "Packages/Reports/Showing figures/Post Edit Bands Table",
  component: PostEditBandsTable,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    bands: { "100": 4_200, "95-99": 900, "75-84": 650, new: 400, "": 1_100 },
    total: 7_250,
  },
} satisfies Meta<typeof PostEditBandsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** How much people changed the text they were given. */
export const Default: Story = {};
