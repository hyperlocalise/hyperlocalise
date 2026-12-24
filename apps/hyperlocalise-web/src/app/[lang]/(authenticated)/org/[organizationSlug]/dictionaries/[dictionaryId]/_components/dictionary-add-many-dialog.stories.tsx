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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { DictionaryAddManyDialog } from "./dictionary-add-many-dialog";

const meta = {
  title: "App/Dictionaries/Add many dialog",
  component: DictionaryAddManyDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    dictionaryId: "dictionary-1",
    locale: "en-US",
    run: async (chunk) => ({
      imported: chunk.lines.length,
      skipped: 0,
      duplicates: 0,
      invalid: 0,
      skippedLines: [],
    }),
    onDone: fn(),
    onPartlySaved: fn(),
  },
} satisfies Meta<typeof DictionaryAddManyDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function pasteWords() {
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.type(dialog.getByRole("textbox"), "Harmonia{Enter}Node.js");
  return dialog;
}

export const Checked: Story = {
  play: async () => {
    const dialog = await pasteWords();
    await expect(await dialog.findByRole("button", { name: "Add 2 words" })).toBeEnabled();
  },
};

/** The pasted words stay, and can't be added until checking them works. */
export const CheckFailed: Story = {
  args: {
    run: async () => {
      throw new Error("Internal server error");
    },
  },
  play: async () => {
    const dialog = await pasteWords();
    await waitFor(() => expect(dialog.getByRole("button", { name: "Try again" })).toBeVisible());
    await expect(dialog.getByRole("button", { name: "Add words" })).toBeDisabled();
  },
};
