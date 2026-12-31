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
import { expect, fn, screen, userEvent } from "storybook/test";

import { LocaleMenu } from "./locale-menu";

const meta = {
  title: "Components/Locale Menu",
  component: LocaleMenu,
  tags: ["autodocs"],
  args: {
    name: "Source language",
    value: "en-US",
    locales: ["en-US", "fr-FR", "de-DE", "ja-JP", "zh-Hant-HK"],
    allowOther: true,
    showCaret: true,
    onValueChange: fn(),
  },
  argTypes: { icon: { control: false }, all: { control: false } },
  render: function Locale(args) {
    const [value, setValue] = useState(args.value);
    return (
      <LocaleMenu
        {...args}
        value={value}
        all={args.all ? { ...args.all, onSelect: () => setValue(null) } : undefined}
        onValueChange={setValue}
      />
    );
  },
} satisfies Meta<typeof LocaleMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A locale is found by its name or code, and one that is missing can be typed. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const field = canvas.getByRole("button", { name: /^Source language:/ });
    await userEvent.click(field);
    // The start of a name is not a code to add.
    await userEvent.type(await screen.findByRole("combobox"), "french{Enter}");
    await expect(field).toHaveAccessibleName("Source language: French (France)");

    await userEvent.click(field);
    await userEvent.type(await screen.findByRole("combobox"), "sw-ke");
    await userEvent.click(await screen.findByRole("option", { name: "Use sw-KE" }));
    await expect(field).toHaveAccessibleName("Source language: Swahili (Kenya)");
  },
};

export const AllLocales: Story = {
  args: { value: null, all: { label: "All languages", onSelect: fn() } },
};
