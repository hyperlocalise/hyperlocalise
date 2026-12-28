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

import { ResultList } from "./result-list";

const meta = {
  title: "UI/Result list",
  component: ResultList,
  tags: ["autodocs"],
  args: {
    lines: [
      { id: "saved", status: "done", text: "Imported 1,284 translations." },
      { id: "unchanged", status: "stopped", text: "Left 4 unchanged rows as they were." },
      {
        id: "refused",
        status: "problem",
        text: "Did not save 2 rows that fail a QA check.",
        detail: "checkout.pay, checkout.cart.summary.free-shipping-threshold",
      },
      { id: "failed", status: "failed", text: "Couldn't read 1 row." },
    ],
  },
} satisfies Meta<typeof ResultList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
