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
import { expect, fn } from "storybook/test";

import { DictionaryVariantsPanel } from "./dictionary-variants-panel";

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Variants panel",
  component: DictionaryVariantsPanel,
  args: {
    groups: [
      { key: "en-Latn", base: "en-US", variants: ["en-AU", "en-GB"], shared: true },
      { key: "de-Latn", base: "de-DE", variants: ["de-AT", "de-CH"], shared: false },
    ],
    canEdit: true,
    pending: false,
    onChange: fn(),
  },
} satisfies Meta<typeof DictionaryVariantsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One switch for each language that has more than one locale. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("switch", { name: /de-AT/ }));
    await expect(args.onChange).toHaveBeenCalledWith("de-DE", true);
  },
};

export const ReadOnly: Story = { args: { canEdit: false } };
