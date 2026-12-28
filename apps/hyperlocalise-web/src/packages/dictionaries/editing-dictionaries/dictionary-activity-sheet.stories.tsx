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
import { expect, fn, screen, within } from "storybook/test";

import { DictionaryActivitySheet, type DictionaryActivityEvent } from "./dictionary-activity-sheet";

const event = (
  id: string,
  eventType: string,
  payload: DictionaryActivityEvent["payload"],
  createdAt: string,
): DictionaryActivityEvent => ({
  id,
  eventType,
  actor: { kind: "user", userId: "mai", displayName: "Mai Tran", credentialId: null },
  target: { displayName: "Product website" },
  payload,
  createdAt,
});

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Activity sheet",
  component: DictionaryActivitySheet,
  args: {
    open: true,
    onOpenChange: fn(),
    dictionaryName: "Product names",
    filter: "all",
    onFilterChange: fn(),
    events: [
      event(
        "event-4",
        "dictionary_words_added",
        { words: ["AuthKit", "Harmonia"], itemCount: 2, locale: "en-US" },
        "2026-05-04T10:30:00.000Z",
      ),
      event(
        "event-3",
        "dictionary_imported",
        { fileName: "brand-terms.csv", itemCount: 212, skippedCount: 6, locale: "en-US" },
        "2026-05-04T09:00:00.000Z",
      ),
      event("event-2", "dictionary_project_attached", {}, "2026-05-03T09:00:00.000Z"),
      event("event-1", "dictionary_created", {}, "2026-05-02T09:00:00.000Z"),
    ],
    isLoading: false,
    loadError: null,
    hasMore: true,
    isLoadingMore: false,
    onLoadMore: fn(),
    now: Date.parse("2026-05-04T15:00:00.000Z"),
  },
} satisfies Meta<typeof DictionaryActivitySheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each event is a sentence, under the day it happened. */
export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole("dialog"));
    await expect(await sheet.findByText(/brand-terms\.csv/)).toBeInTheDocument();
    await userEvent.click(sheet.getByRole("button", { name: "Imports" }));
    await expect(args.onFilterChange).toHaveBeenCalledWith("imports");
  },
};

export const Loading: Story = { args: { events: [], isLoading: true, hasMore: false } };

export const Empty: Story = { args: { events: [], hasMore: false } };

export const LoadFailed: Story = {
  args: {
    events: [],
    hasMore: false,
    loadError: { message: "Couldn't load the activity.", onRetry: fn() },
  },
};
