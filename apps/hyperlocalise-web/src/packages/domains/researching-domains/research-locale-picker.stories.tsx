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
      { id: "france-fr", label: "French (France)" },
      { id: "germany-de", label: "German (Germany)" },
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
    await userEvent.click(canvas.getByRole("combobox", { name: "Research language" }));
    await userEvent.click(await screen.findByRole("option", { name: "German (Germany)" }));
    await expect(args.onLocaleChange).toHaveBeenCalledWith("germany-de");
  },
};

/** For people who may not change the domain's locales. */
export const ReadOnly: Story = { args: { onEditLocales: undefined } };
