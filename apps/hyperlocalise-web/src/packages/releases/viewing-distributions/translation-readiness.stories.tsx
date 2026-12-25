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

import {
  loaded,
  loading,
  notLoaded,
} from "@/packages/releases/browsing-distributions/release-load.fixture";
import type { ReleaseReview } from "@/packages/releases/reviewing-releases/release-review";

import { TranslationReadiness } from "./translation-readiness";

const locale = (
  code: string,
  publishedEntries: number,
  excluded: Partial<ReleaseReview["locales"][number]["excluded"]> = {},
): ReleaseReview["locales"][number] => ({
  locale: code,
  isSource: false,
  publishedEntries,
  added: publishedEntries,
  updated: 0,
  removed: 0,
  empty: publishedEntries === 0,
  emptied: false,
  removedFromRelease: false,
  excluded: {
    untranslated: 0,
    not_approved: 0,
    waiting_for_reviews: 0,
    source_outdated: 0,
    ...excluded,
  },
});

const meta = {
  title: "Packages/Releases/Viewing distributions/Translation readiness",
  component: TranslationReadiness,
  args: {
    review: loaded({
      locales: [
        locale("fr-FR", 1284),
        locale("zh-Hant-HK", 1120, { untranslated: 82, waiting_for_reviews: 82 }),
        locale("ar", 0, { untranslated: 1284 }),
      ],
    }),
    renderEditorLink: (code) => <a href={`#${code}`} />,
  },
} satisfies Meta<typeof TranslationReadiness>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("link")).toHaveLength(2);
  },
};

export const Loading: Story = { args: { review: loading } };

export const NotLoaded: Story = { args: { review: notLoaded("The files could not be read.") } };
