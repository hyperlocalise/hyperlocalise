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

import type { MemoryReplacePreview, MemoryReplaceResult } from "./memory-replace";
import { ReplaceInMemoryDialog } from "./replace-in-memory-dialog";

const preview: MemoryReplacePreview = {
  matching: 24,
  skipped: 2,
  skippedMarkup: 1,
  truncated: false,
  asOf: "2026-12-24T10:00:00Z",
  samples: [
    {
      id: "basket",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Your basket is empty",
      targetText: "Votre panier est vide",
      replacedText: "Votre sac est vide",
    },
  ],
};

const meta = {
  title: "Packages/Memories/Replacing text/Find and replace",
  component: ReplaceInMemoryDialog,
  args: {
    localeCoverage: ["fr-FR", "ja-JP"],
    isListFiltered: false,
    onFind: fn(async () => preview),
    onReplace: fn(async (): Promise<MemoryReplaceResult> => ({
      updated: 24,
      skipped: 0,
      stopped: false,
    })),
    onChanged: fn(),
    onReplaced: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ReplaceInMemoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const find: NonNullable<Story["play"]> = async ({ userEvent }) => {
  await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "panier");
  await userEvent.type(screen.getByRole("textbox", { name: "Replace with" }), "sac");
  await userEvent.click(screen.getByRole("button", { name: "Find" }));
};

/** Shows what changes first. Only the second click replaces. */
export const Default: Story = {
  play: async (context) => {
    await find(context);
    const { args, userEvent } = context;
    await userEvent.click(await screen.findByRole("button", { name: /Replace in 24/ }));
    await waitFor(() => expect(args.onReplaced).toHaveBeenCalled());
    await expect(args.onReplace).toHaveBeenCalledWith(
      expect.objectContaining({
        asOf: preview.asOf,
        request: expect.objectContaining({ find: "panier", replace: "sac", field: "target" }),
      }),
    );
  },
};

export const Found: Story = { args: { isListFiltered: true, listLocale: "fr-FR" }, play: find };

export const NothingFound: Story = {
  args: { onFind: fn(async () => ({ ...preview, matching: 0, skipped: 0, samples: [] })) },
  play: find,
};

export const Failed: Story = {
  args: { onFind: fn(() => Promise.reject(new Error("The memory is busy. Try again."))) },
  play: async (context) => {
    await find(context);
    await expect(await screen.findByText("The memory is busy. Try again.")).toBeInTheDocument();
  },
};
