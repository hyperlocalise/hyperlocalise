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
import { expect, waitFor } from "storybook/test";

import { MarketingFooter } from "./marketing-footer";
import { footerColumns } from "./marketing-page-content";

function MarketingFooterShowcase() {
  return (
    <div className="mx-auto max-w-7xl px-5 pt-16 sm:px-8 lg:px-10">
      <MarketingFooter columns={footerColumns} />
    </div>
  );
}

const meta = {
  title: "Marketing/Footer",
  component: MarketingFooterShowcase,
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof MarketingFooterShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("navigation", { name: "Site map" })).toBeVisible());
    await waitFor(() =>
      expect(canvas.getByRole("link", { name: "All comparisons New" })).toBeVisible(),
    );
  },
};
