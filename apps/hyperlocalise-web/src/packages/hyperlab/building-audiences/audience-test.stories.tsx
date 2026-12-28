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

import { HyperlabAudienceTest } from "./audience-test";

const meta = {
  title: "Packages/Hyperlab/Building audiences/AudienceTest",
  component: HyperlabAudienceTest,
  tags: ["autodocs"],
  args: {
    group: {
      type: "and",
      rules: [{ type: "attribute", name: "country", match: "exact", value: "JP" }],
      nested: [],
    },
  },
} satisfies Meta<typeof HyperlabAudienceTest>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Match: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Country" }), "JP{Enter}");
    await expect(canvas.getByRole("status")).toHaveTextContent("JP");
  },
};

export const NoMatch: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Country" }), "FR{Enter}");
    await expect(canvas.getByRole("status")).not.toBeEmptyDOMElement();
  },
};
