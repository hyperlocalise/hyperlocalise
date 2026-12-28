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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, waitFor } from "storybook/test";

import { AddMemoryEntryDialog } from "./add-memory-entry-dialog";
import type { NewMemoryEntry } from "./memory-entry-details";

const meta = {
  title: "Packages/Memories/Editing entries/Add entry",
  component: AddMemoryEntryDialog,
  args: {
    open: true,
    entry: {
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "",
      targetText: "",
      key: "",
      reviewStatus: "approved",
    },
    onEntryChange: fn(),
    sourceLocaleOrigin: "memory",
    localeCoverage: ["en-US", "fr-FR"],
    canReview: true,
    onAdd: fn(async () => undefined),
    onClose: fn(),
  },
  render: function Render(args) {
    const [entry, setEntry] = useState<NewMemoryEntry>(args.entry);
    return (
      <AddMemoryEntryDialog
        {...args}
        entry={entry}
        onEntryChange={(patch) => setEntry((current) => ({ ...current, ...patch }))}
      />
    );
  },
} satisfies Meta<typeof AddMemoryEntryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The button can be pressed at once, and says which texts are still empty. */
export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const add = await screen.findByRole("button", { name: "Add entry" });
    await userEvent.click(add);
    await waitFor(() => expect(screen.getByText("2 fields to fix")).toBeVisible());
    await expect(args.onAdd).not.toHaveBeenCalled();
    await userEvent.type(screen.getByRole("textbox", { name: "Source text" }), "Hello ");
    await userEvent.type(screen.getByRole("textbox", { name: "Target text" }), "Bonjour");
    await userEvent.click(add);
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
    await expect(args.onAdd).toHaveBeenCalledWith({
      ...args.entry,
      sourceText: "Hello",
      targetText: "Bonjour",
    });
  },
};

/** People who can't approve can only add a draft. */
export const DraftOnly: Story = { args: { canReview: false } };

export const Failed: Story = {
  args: {
    entry: { ...meta.args.entry, sourceText: "Hello", targetText: "Bonjour" },
    onAdd: fn(() => Promise.reject(new Error("This entry is already in the memory."))),
  },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Add entry" }));
    await expect(
      await screen.findByText("This entry is already in the memory."),
    ).toBeInTheDocument();
    await expect(args.onClose).not.toHaveBeenCalled();
  },
};
