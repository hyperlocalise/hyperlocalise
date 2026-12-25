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

import { DictionaryHeader } from "./dictionary-header";

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Header",
  component: DictionaryHeader,
  args: {
    dictionary: {
      name: "Product names",
      description: "Brand and feature names that should never be flagged as misspelled.",
      wordCount: 1286,
    },
    isLoading: false,
    loadError: null,
    backLink: <a href="/org/acme/dictionaries" />,
    status: "active",
    localeCounts: [
      { locale: "en-US", count: 640 },
      { locale: "de-DE", count: 320 },
      { locale: "fr-FR", count: 180 },
      { locale: "ja-JP", count: 96 },
      { locale: "vi-VN", count: 50 },
    ],
    locale: "en-US",
    canWrite: true,
    saving: false,
    duplicating: false,
    deleting: false,
    onLocaleChange: fn(),
    onStatusChange: fn(),
    onEditDetails: fn(),
    onDuplicate: fn(),
    onExport: fn(),
    onShowActivity: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof DictionaryHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /320/ }));
    await expect(args.onLocaleChange).toHaveBeenCalledWith("de-DE");
  },
};

/** What people who can edit do to the whole dictionary. */
export const Actions: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));
    await expect(args.onStatusChange).toHaveBeenCalledWith("archived");
  },
};

export const ReadOnly: Story = {
  args: { canWrite: false },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await expect(await screen.findAllByRole("menuitem")).toHaveLength(1);
  },
};

export const Loading: Story = { args: { dictionary: null, localeCounts: [], isLoading: true } };

export const LoadFailed: Story = {
  args: { dictionary: null, localeCounts: [], loadError: "Couldn't load this dictionary." },
};
