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

import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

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

/** Nothing is chosen for people. What is missing shows once they try to start. */
export const NothingChosen: Story = {
  args: {
    initialScope: { kind: "file", sourcePath: "" },
    onConfirm: fn(),
    files: [
      "packages/checkout/src/features/payment-methods/locales/en-US/payment-method-picker.json",
      "locales/en/checkout.json",
    ],
  },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Start matching" }));
    await waitFor(() => expect(screen.getByText("Choose a file.")).toBeVisible());
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /^File:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /picker\.json$/ }));
    await waitFor(() => expect(screen.queryByText("Choose a file.")).not.toBeInTheDocument());
  },
};

/** Only the strings the person picked. */
export const PickedStrings: Story = { args: { initialScope: { kind: "keys", keys: strings } } };

/** Chooses what to look for on screenshots that are uploaded next. */
export const BeforeUpload: Story = { args: { mode: "upload", screenshotCount: 0 } };
