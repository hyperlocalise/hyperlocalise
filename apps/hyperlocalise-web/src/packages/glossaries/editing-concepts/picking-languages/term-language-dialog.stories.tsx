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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { TermLanguageDialog } from "./term-language-dialog";

const MANY = [
  "ar-SA",
  "ca-ES",
  "de-DE",
  "es-419",
  "fr-CA",
  "fr-FR",
  "ja-JP",
  "ko-KR",
  "pt-BR",
  "sr-Latn-RS",
  "th-TH",
  "vi-VN",
  "zh-Hant-HK",
];

const meta = {
  title: "Packages/Glossaries/Editing concepts/Picking languages/Term language dialog",
  component: TermLanguageDialog,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: { open: true, onOpenChange: fn(), locales: MANY.slice(2, 6), onPick: fn() },
} satisfies Meta<typeof TermLanguageDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A long list can be searched, by name or by code. Enter picks the first one. */
export const ManyLanguages: Story = {
  args: { locales: MANY },
  play: async ({ args }) => {
    const search = await screen.findByRole("searchbox", { name: "Search languages…" });
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "nothing");
    await expect(screen.getByText("No language of this glossary matches.")).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, "fr-c{Enter}");
    await waitFor(() => expect(args.onPick).toHaveBeenCalledWith("fr-CA"));
  },
};
