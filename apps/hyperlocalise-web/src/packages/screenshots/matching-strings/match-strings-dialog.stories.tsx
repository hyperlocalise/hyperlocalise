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

import { MatchStringsDialog } from "./match-strings-dialog";

const strings = [
  { id: "key-1", key: "checkout.title", sourceText: "Checkout" },
  { id: "key-2", key: "checkout.pay", sourceText: "Pay now" },
];

const meta = {
  title: "Packages/Screenshots/Matching strings/Match Strings Dialog",
  component: MatchStringsDialog,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    open: true,
    mode: "match",
    screenshotCount: 3,
    files: ["locales/en/app.json", "locales/en/checkout.json"],
    initialScope: { kind: "project" },
    onSearchKeys: async () => strings,
    onConfirm: () => undefined,
    onOpenChange: () => undefined,
  },
} satisfies Meta<typeof MatchStringsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Looks for any of the project's strings on the screenshots. */
export const WholeProject: Story = {};

/** Only the strings of one file. */
export const OneFile: Story = {
  args: { initialScope: { kind: "file", sourcePath: "locales/en/checkout.json" } },
};

/** Only the strings the person picked. */
export const PickedStrings: Story = { args: { initialScope: { kind: "keys", keys: strings } } };

/** Chooses what to look for on screenshots that are uploaded next. */
export const BeforeUpload: Story = { args: { mode: "upload", screenshotCount: 0 } };
