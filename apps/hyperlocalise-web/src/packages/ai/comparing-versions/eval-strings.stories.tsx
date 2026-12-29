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
import { expect, fn } from "storybook/test";

import { stringResults, testSet } from "./comparing-versions.fixture";
import { EvalStrings } from "./eval-strings";

const meta = {
  title: "Packages/AI/Comparing versions/EvalStrings",
  component: EvalStrings,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    results: stringResults,
    testSet,
    error: false,
    onRetry: fn(),
    filter: "all",
    onFilterChange: fn(),
    onMore: fn(),
    loadingMore: false,
    onExport: fn(async () => {}),
  },
} satisfies Meta<typeof EvalStrings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(stringResults.length);
    await expect(canvas.getByText("Broken")).toBeInTheDocument();
    await expect(canvas.getByText("No translation")).toBeInTheDocument();
    // The reason stands with the translation that lost.
    await expect(canvas.getByText(/^Terminology:/)).toHaveTextContent("Einkauf");
    await expect(canvas.getAllByText(/^(Terminology|Style):/)).toHaveLength(2);
    await userEvent.click(canvas.getByRole("radio", { name: "Current is better" }));
    await expect(args.onFilterChange).toHaveBeenCalledWith("baseline");
    await userEvent.click(canvas.getByRole("button", { name: "Export as CSV" }));
    await expect(args.onExport).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Show more" }));
    await expect(args.onMore).toHaveBeenCalledOnce();
  },
};

export const NotExported: Story = {
  args: { onExport: fn(() => Promise.reject(new Error("Try again in a minute"))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Export as CSV" }));
    await expect(await canvas.findByText(/Couldn't export the strings/)).toBeInTheDocument();
  },
};

export const NothingHere: Story = { args: { results: [], filter: "none", onMore: undefined } };

export const Loading: Story = { args: { results: undefined, onMore: undefined } };

export const NotLoaded: Story = {
  args: { results: undefined, error: true, onMore: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load the strings")).toBeInTheDocument();
  },
};
