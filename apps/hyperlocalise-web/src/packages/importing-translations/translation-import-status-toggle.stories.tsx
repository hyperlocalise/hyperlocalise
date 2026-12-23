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
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { TranslationImportStatusToggle } from "./translation-import-status-toggle";

const meta = {
  title: "Packages/Importing translations/Status Toggle",
  component: TranslationImportStatusToggle,
  args: { value: "needs_review", onChange: fn() },
  render: function Toggle(args) {
    const [value, setValue] = useState(args.value);
    return (
      <TranslationImportStatusToggle
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof TranslationImportStatusToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    const [changed] = canvas.getAllByRole("button");
    await userEvent.click(changed!);
    await expect(args.onChange).toHaveBeenCalledWith("approve_changed");
  },
};

export const WithoutHelp: Story = { args: { showHelp: false } };

/** Someone who can't approve gets a note instead of the choice. */
export const CannotApprove: Story = {
  args: { canApprove: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

export const Disabled: Story = { args: { disabled: true } };
