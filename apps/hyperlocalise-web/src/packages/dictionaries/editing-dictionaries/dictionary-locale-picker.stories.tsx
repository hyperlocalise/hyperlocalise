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

import { DictionaryLocalePicker } from "./dictionary-locale-picker";

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Locale picker",
  component: DictionaryLocalePicker,
  args: {
    locale: "en-US",
    localeCounts: [
      { locale: "en-US", count: 640 },
      { locale: "de-DE", count: 320 },
    ],
    projectLocales: ["en-US", "fr-FR", "ja-JP"],
    onChange: fn(),
  },
} satisfies Meta<typeof DictionaryLocalePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Locales with words come first, then the other locales of its projects. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /en-US/ }));
    await userEvent.click(await screen.findByRole("option", { name: /French/ }));
    await expect(args.onChange).toHaveBeenCalledWith("fr-FR");
  },
};

/** People can also type a locale that no project uses yet. */
export const AnotherLocale: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /en-US/ }));
    await userEvent.type(await screen.findByRole("combobox"), "pt-BR");
    await expect(await screen.findByRole("option", { name: /pt-BR/ })).toBeEnabled();
  },
};
