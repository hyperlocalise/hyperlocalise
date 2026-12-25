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
import { expect, fn, screen, within } from "storybook/test";

import {
  hyperlabJapanAudience,
  hyperlabTrialPack,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import type { HyperlabVisitorResult } from "./visitor";

import { HyperlabTestVisitorDialog } from "./test-visitor-dialog";

const running: HyperlabVisitorResult = {
  outcome: "matched",
  delivery: "running",
  variant: { id: "variant-2", key: "new-headline" },
  flags: [
    { key: "japan-checkout-cta", enabled: true, value: { label: "Buy now" }, answeredBy: null },
  ],
  pack: {
    status: "served",
    distributionId: hyperlabTrialPack.id,
    name: hyperlabTrialPack.name,
    hash: hyperlabTrialPack.hash,
    baseUrl: "https://cdn.example.com",
    format: "json",
    sequence: 1,
    locale: "ja-JP",
    locales: ["ja-JP"],
  },
};

const meta = {
  title: "Packages/Hyperlab/Testing visitors/HyperlabTestVisitorDialog",
  component: HyperlabTestVisitorDialog,
  tags: ["autodocs"],
  args: {
    audiences: [hyperlabJapanAudience],
    onCheck: fn(async () => running),
  },
} satisfies Meta<typeof HyperlabTestVisitorDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Test visitor" }));
    await expect(await screen.findByRole("dialog")).toBeInTheDocument();
  },
};

/** The version, the flags and the strings that this visitor gets. */
export const Matched: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Test visitor" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Visitor ID" }), "visitor-1042");
    await userEvent.click(dialog.getByRole("button", { name: "Check" }));
    await expect(await dialog.findByTestId("visitor-result")).toHaveTextContent("new-headline");
  },
};

export const CouldNotCheck: Story = {
  args: {
    onCheck: fn(async () => {
      throw new Error("offline");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Test visitor" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Visitor ID" }), "visitor-1042");
    await userEvent.click(dialog.getByRole("button", { name: "Check" }));
    await expect(await dialog.findByRole("alert")).toBeInTheDocument();
  },
};
