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
import { expect, fn, userEvent } from "storybook/test";

import { NothingFound } from "./nothing-found";

const meta = {
  title: "UI/Nothing Found",
  component: NothingFound,
  tags: ["autodocs"],
  args: { things: "glossaries", query: "chekout", onClearSearch: fn(), onClearFilters: fn() },
} satisfies Meta<typeof NothingFound>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("No glossaries match “chekout”");
    await expect(canvas.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Clear search" }));
    await expect(args.onClearSearch).toHaveBeenCalled();
  },
};

/** Each one goes on its own: turning the filters off often is enough. */
export const SearchAndFilters: Story = {
  args: { things: "jobs", query: "invoice", isFiltered: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No jobs match “invoice”")).toBeVisible();
    await expect(
      canvas.getByText(
        "Searched names, files, projects, people and languages. Your filters are on too.",
      ),
    ).toBeVisible();
    await expect(canvas.getAllByRole("button")).toHaveLength(2);
  },
};

/** Without a search it doesn't say where it looked. */
export const FiltersOnly: Story = {
  args: { things: "jobs", query: "", isFiltered: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No jobs match your filters")).toBeVisible();
    await expect(canvas.queryByText(/^Searched/)).not.toBeInTheDocument();
  },
};

export const LongSearch: Story = {
  args: { things: "files", query: "src/locales/very/long/path/".repeat(8), size: "compact" },
};
