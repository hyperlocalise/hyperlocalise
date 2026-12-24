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

import {
  TranslationImportProtectionOptions,
  TranslationImportReviewOnlyNote,
} from "./translation-import-protection-options";

const meta = {
  title: "Packages/Importing translations/Protection Options",
  component: TranslationImportProtectionOptions,
  subcomponents: { TranslationImportReviewOnlyNote },
  tags: ["autodocs"],
  argTypes: { value: { control: false } },
  args: { value: { allowEqualToSource: false, overwriteApproved: false }, onChange: fn() },
  render: function Options(args) {
    const [value, setValue] = useState(args.value);
    return (
      <TranslationImportProtectionOptions
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof TranslationImportProtectionOptions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both protections are on until someone turns them off. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    const [overwrite] = canvas.getAllByRole("checkbox");
    await userEvent.click(overwrite!);
    await expect(args.onChange).toHaveBeenCalledWith({
      allowEqualToSource: false,
      overwriteApproved: true,
    });
    await expect(overwrite).toBeChecked();
  },
};

/** Someone who can't approve doesn't get the choice to replace approved translations. */
export const CannotApprove: Story = {
  args: { canApprove: false },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("checkbox")).toHaveLength(1);
  },
};

/** While the import runs. */
export const Disabled: Story = { args: { disabled: true } };

/** `TranslationImportReviewOnlyNote` says why there is less to choose. */
export const ReviewOnlyNote: Story = { render: () => <TranslationImportReviewOnlyNote /> };
