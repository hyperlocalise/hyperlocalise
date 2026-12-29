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

import { ResearchLocalePicker } from "./research-locale-picker";

const meta = {
  title: "Packages/Domains/Researching domains/Research locale picker",
  component: ResearchLocalePicker,
  tags: ["autodocs"],
  args: {
    locales: [
      { id: "france-fr", label: "French (France)", locale: "fr-FR" },
      { id: "germany-de", label: "German (Germany)", locale: "de-DE" },
    ],
    localeId: "france-fr",
    onLocaleChange: fn(),
    onEditLocales: fn(),
  },
} satisfies Meta<typeof ResearchLocalePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Changing: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole("button", { name: "French (France)", pressed: true }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "German (Germany)" }));
    await expect(args.onLocaleChange).toHaveBeenCalledWith("germany-de");
  },
};

/** For people who may not change the domain's locales. */
export const ReadOnly: Story = { args: { onEditLocales: undefined } };

const MANY = [
  ["ar-SA", "Arabic (Saudi Arabia)"],
  ["zh-TW", "Chinese, Traditional (Taiwan)"],
  ["nl-NL", "Dutch (Netherlands)"],
  ["fr-FR", "French (France)"],
  ["de-DE", "German (Germany)"],
  ["it-IT", "Italian (Italy)"],
  ["ja-JP", "Japanese (Japan)"],
  ["ko-KR", "Korean (South Korea)"],
  ["pt-BR", "Portuguese (Brazil)"],
  ["es-ES", "Spanish (Spain)"],
  ["vi-VN", "Vietnamese (Vietnam)"],
].map(([locale, label]) => ({ id: locale!, locale: locale!, label: label! }));

/** The first languages stay in the line, and the picked one always does. */
export const ManyLanguages: Story = {
  args: { locales: MANY, localeId: "vi-VN" },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole("button", { name: "Vietnamese (Vietnam)", pressed: true }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "5 more languages" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Spanish (Spain)" }));
    await expect(args.onLocaleChange).toHaveBeenCalledWith("es-ES");
  },
};
