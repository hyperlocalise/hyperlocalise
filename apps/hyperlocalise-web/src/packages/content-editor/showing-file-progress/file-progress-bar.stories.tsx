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
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

import type { FileCountFilter } from "./file-progress";
import { FileProgressBar } from "./file-progress-bar";

const always: (filter: FileCountFilter) => boolean = () => true;

const meta = {
  title: "CAT/File progress",
  component: FileProgressBar,
  args: {
    locale: "vi",
    counts: {
      total: 50,
      untranslated: 10,
      needsReview: 8,
      approved: 32,
      wordsLeft: 148,
      qaIssues: 7,
      openQueries: 3,
    },
    activeFilter: null,
    canFilterBy: always,
    onFilterChange: () => {},
  },
  render: function FileProgressStory(args) {
    const [filter, setFilter] = useState<FileCountFilter | null>(args.activeFilter);
    return <FileProgressBar {...args} activeFilter={filter} onFilterChange={setFilter} />;
  },
} satisfies Meta<typeof FileProgressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HalfDone: Story = {
  play: async ({ canvas }) => {
    const untranslated = canvas.getByRole("button", { name: "10 Untranslated" });
    await userEvent.click(untranslated);
    await expect(untranslated).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(untranslated);
    await expect(untranslated).toHaveAttribute("aria-pressed", "false");
  },
};

export const Filtered: Story = { args: { activeFilter: "needs_review" } };

export const NothingLeft: Story = {
  args: {
    counts: {
      total: 50,
      untranslated: 0,
      needsReview: 0,
      approved: 50,
      wordsLeft: 0,
      qaIssues: 0,
      openQueries: 0,
    },
  },
};

export const LargeFile: Story = {
  args: {
    locale: "zh-Hant-HK",
    counts: {
      total: 121_000,
      untranslated: 98_412,
      needsReview: 12_388,
      approved: 10_200,
      wordsLeft: 1_310_482,
      qaIssues: 6_104,
      openQueries: 1_240,
    },
  },
};

/** Phrase, Lokalise and Smartling can't filter by status. */
export const WithoutFilters: Story = {
  args: {
    counts: { total: 50, untranslated: 10, needsReview: 8, approved: 32, wordsLeft: 148 },
    canFilterBy: () => false,
  },
};
