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

import { GuidelinePassage } from "./guideline-passage";

const meta = {
  title: "Packages/QA/Reviewing findings/Guideline Passage",
  component: GuidelinePassage,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { text: "Address the reader as vous. Use tu only in quotes from customers." },
} satisfies Meta<typeof GuidelinePassage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The part of the guideline that a finding is about. */
export const Default: Story = {};

/** A long passage scrolls. */
export const Long: Story = {
  args: {
    text: Array.from(
      { length: 12 },
      () => "Address the reader as vous. Use tu only in quotes from customers.",
    ).join("\n"),
  },
};
