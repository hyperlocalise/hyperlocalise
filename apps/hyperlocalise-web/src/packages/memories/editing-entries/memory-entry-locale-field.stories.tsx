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
import { expect, fn } from "storybook/test";

import { MemoryEntryLocaleField } from "./memory-entry-locale-field";

const meta = {
  title: "Packages/Memories/Editing entries/Locale field",
  component: MemoryEntryLocaleField,
  args: {
    label: "Target language",
    value: "fr-FR",
    locales: ["en-US", "fr-FR", "ja-JP"],
    onValueChange: fn(),
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <MemoryEntryLocaleField
        {...args}
        value={value}
        onValueChange={(locale) => {
          args.onValueChange(locale);
          setValue(locale);
        }}
      />
    );
  },
} satisfies Meta<typeof MemoryEntryLocaleField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A locale that is not in the list can be typed. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /custom/i }));
    await userEvent.type(canvas.getByRole("textbox"), "sw-ke{Enter}");
    await expect(args.onValueChange).toHaveBeenCalledWith("sw-KE");
  },
};
