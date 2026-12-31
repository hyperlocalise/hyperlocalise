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

import { LocalesMenu } from "./locales-menu";

const meta = {
  title: "Components/Locales Menu",
  component: LocalesMenu,
  tags: ["autodocs"],
  args: {
    name: "Target languages",
    placeholder: "Target languages",
    value: ["fr-FR", "de-DE", "ja-JP"],
    sourceLocale: "en-US",
    onValueChange: fn(),
  },
  render: function Locales(args) {
    const [value, setValue] = useState(args.value);
    return <LocalesMenu {...args} value={value} onValueChange={setValue} />;
  },
} satisfies Meta<typeof LocalesMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The list stays open for more, and a locale that it doesn't have can be typed. */
export const ChooseAndType: Story = {
  args: { value: [] },
  play: async ({ canvas }) => {
    const field = canvas.getByRole("button", { name: /^Target languages:/ });
    await userEvent.click(field);
    await userEvent.click(await screen.findByRole("option", { name: /fr-FR$/ }));
    await expect(field).toHaveAccessibleName("Target languages: French (France)");

    const search = await screen.findByRole("combobox");
    // The source locale can't be typed either.
    await userEvent.type(search, "en-us");
    await screen.findByText("No matches");
    await userEvent.clear(search);
    await userEvent.type(search, "sw-ug");
    await userEvent.click(await screen.findByRole("option", { name: "Add sw-UG" }));
    await expect(field).toHaveAccessibleName("Target languages: French (France), Swahili (Uganda)");
  },
};
