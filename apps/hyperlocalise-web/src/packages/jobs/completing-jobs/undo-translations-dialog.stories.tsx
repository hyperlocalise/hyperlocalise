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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { UndoTranslationsDialog } from "./undo-translations-dialog";

const undo = fn();

const meta = {
  title: "Packages/Jobs/Completing jobs/Undo Translations Dialog",
  component: UndoTranslationsDialog,
  tags: ["autodocs"],
  args: { open: true, onOpenChange: fn(), locales: ["fr-FR"], onUndo: undo },
} satisfies Meta<typeof UndoTranslationsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneLanguage: Story = {
  play: async () => {
    undo.mockClear();
    const panel = within(await screen.findByRole("alertdialog"));
    await expect(panel.queryByRole("combobox")).toBeNull();
    await userEvent.click(panel.getByRole("button", { name: "Undo translations" }));
    await expect(undo).toHaveBeenCalledWith({});
  },
};

export const ChooseALanguage: Story = {
  args: { locales: ["fr-FR", "de-DE", "ja-JP"] },
  play: async () => {
    undo.mockClear();
    const panel = within(await screen.findByRole("alertdialog"));
    await userEvent.click(panel.getByRole("combobox", { name: "Languages" }));
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    await userEvent.click(panel.getByRole("button", { name: "Undo translations" }));
    await expect(undo).toHaveBeenCalledWith({ targetLocale: "de-DE" });
  },
};
