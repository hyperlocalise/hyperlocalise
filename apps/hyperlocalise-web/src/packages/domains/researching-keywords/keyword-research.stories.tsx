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
import { expect, fn, screen } from "storybook/test";

import { KeywordResearch } from "./keyword-research";
import { storyKeywordCatalog } from "./researching-keywords.fixture";

const idea = { ...storyKeywordCatalog.keywords[0]!, id: "idea", keyword: "traduction rapide" };
const api = {
  expandKeywords: async () => ({ ideas: [idea] }),
  inspectSerp: async () => ({ results: storyKeywordCatalog.serpByKeywordId.automatic! }),
  saveKeywords: fn(async () => {}),
  trackRanks: fn(async () => {}),
  reloadResearch: async () => {},
};

const meta = {
  title: "Packages/Domains/Researching keywords/Keyword research",
  component: KeywordResearch,
  tags: ["autodocs"],
  args: { catalog: storyKeywordCatalog, api },
} satisfies Meta<typeof KeywordResearch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A search shows ideas in place of the saved keywords, with the results of the first one. */
export const Searching: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText("Keyword or phrase"), "traduction");
    await userEvent.click(canvas.getByRole("button", { name: "Search keywords" }));
    await expect(await canvas.findByRole("button", { name: "traduction rapide" })).toBeVisible();
  },
};

/** The bar of selected keywords says how many were saved. */
export const Saving: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select logiciel de traduction" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Save/ }));
    await expect(await screen.findByText("1 keyword saved")).toBeInTheDocument();
  },
};

/** The reason shows where the search was started. */
export const SearchFailed: Story = {
  args: {
    api: { ...api, expandKeywords: () => Promise.reject(new Error("The daily limit is reached.")) },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText("Keyword or phrase"), "traduction");
    await userEvent.click(canvas.getByRole("button", { name: "Search keywords" }));
    await expect(await canvas.findByText("The daily limit is reached.")).toBeInTheDocument();
  },
};

/** A preview domain has no requests, so a search looks through its own keywords. */
export const Preview: Story = { args: { api: null } };

export const Empty: Story = {
  args: { catalog: { ...storyKeywordCatalog, keywords: [], serpByKeywordId: {} } },
};
