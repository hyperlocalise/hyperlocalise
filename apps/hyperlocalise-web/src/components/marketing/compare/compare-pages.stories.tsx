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

import { CompareDetailPage } from "./compare-detail-page";
import { CompareIndexPage } from "./compare-index-page";
import { getComparePageBySlug, getComparePages, type CompareSlug } from "./compare-page-content";

const LOCALE = "en";

function ComparePagesShowcase({ slug }: { slug?: CompareSlug }) {
  const page = slug ? getComparePageBySlug(LOCALE, slug) : null;

  return (
    <div className="pt-16">
      {page ? (
        <CompareDetailPage locale={LOCALE} page={page} />
      ) : (
        <CompareIndexPage locale={LOCALE} pages={getComparePages(LOCALE)} />
      )}
    </div>
  );
}

const meta = {
  title: "Marketing/Compare/Pages",
  component: ComparePagesShowcase,
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof ComparePagesShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Index: Story = {
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", {
          level: 1,
          name: "People keep asking their platform for this",
        }),
      ).toBeVisible(),
    );
  },
};

export const Crowdin: Story = {
  args: { slug: "crowdin" },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("heading", { level: 1 })).toBeVisible());
    await expect(canvas.getAllByRole("table").length).toBeGreaterThan(0);
  },
};

export const DeepL: Story = {
  args: { slug: "deepl" },
};
