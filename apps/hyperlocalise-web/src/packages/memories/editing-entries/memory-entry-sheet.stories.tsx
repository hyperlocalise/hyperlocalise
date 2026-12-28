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
import { expect, fn, screen, waitFor } from "storybook/test";

import type { MemoryEntrySaveResult } from "./memory-entry-details";
import { memoryEntryDetailsFixture } from "./memory-entry-details.fixture";
import { MemoryEntrySheet } from "./memory-entry-sheet";

const meta = {
  title: "Packages/Memories/Editing entries/Entry panel",
  component: MemoryEntrySheet,
  args: {
    entryId: "checkout",
    detail: memoryEntryDetailsFixture,
    isLoading: false,
    isFetching: false,
    isError: false,
    onRetry: fn(),
    localeCoverage: ["en-US", "fr-FR"],
    canEdit: true,
    canReview: true,
    open: true,
    onOpenChange: fn(),
    onOpenVariant: fn(),
    onSave: fn(async (): Promise<MemoryEntrySaveResult> => "saved"),
    onRestore: fn(async (): Promise<MemoryEntrySaveResult> => "saved"),
  },
} satisfies Meta<typeof MemoryEntrySheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /Restore/ }));
    await expect(args.onRestore).toHaveBeenCalledWith(1);
  },
};

/** Says when the translation misses a placeholder of its source, and puts it in. */
export const Editing: Story = {
  args: { startInEditMode: true },
  play: async ({ args, userEvent }) => {
    const target = await screen.findByRole("textbox", { name: "Target" });
    await userEvent.clear(target);
    await userEvent.type(target, "Payer");
    await expect(await screen.findByTestId("tm-entry-placeholder-check")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        reviewStatus: "approved",
        content: {
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceText: "Pay {amount} now",
          targetText: "Payer",
          context: "Button on the checkout page",
        },
      }),
    );
  },
};

/** Someone else saved the entry first, so people load it again before they save. */
export const Stale: Story = {
  args: {
    startInEditMode: true,
    onSave: fn(async (): Promise<MemoryEntrySaveResult> => "stale"),
  },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    await userEvent.click(await screen.findByRole("button", { name: /Load latest/ }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

export const ReadOnly: Story = { args: { canEdit: false, canReview: false } };

export const Loading: Story = {
  args: { detail: undefined, isLoading: true, isFetching: true },
};

export const NotLoaded: Story = { args: { detail: undefined, isError: true } };
