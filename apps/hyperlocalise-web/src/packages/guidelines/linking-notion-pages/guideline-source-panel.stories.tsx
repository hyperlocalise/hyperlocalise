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
import { expect, screen, waitFor, within } from "storybook/test";

import { notionSource } from "@/packages/guidelines/editing-guidelines/guidelines.fixture";

import { GuidelineSourcePanel } from "./guideline-source-panel";

const meta = {
  title: "Packages/Guidelines/Linking notion pages/Panel",
  component: GuidelineSourcePanel,
  parameters: { layout: "padded" },
  args: {
    source: notionSource,
    canUpdate: true,
    onCheck: async () => "unchanged" as const,
    onUnlink: async () => undefined,
  },
} satisfies Meta<typeof GuidelineSourcePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoChanges: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Check now" }));
    const mark = await canvas.findByText("No changes");
    await waitFor(() => expect(mark).toBeVisible());
  },
};

export const CheckFailed: Story = {
  args: {
    onCheck: async () => {
      throw new Error("Notion didn't answer. Try again in a minute.");
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Check now" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Notion didn't answer");
  },
};

/** The question stays open and says why. */
export const UnlinkFailed: Story = {
  args: {
    onUnlink: async () => {
      throw new Error("Only admins can unlink guidelines.");
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Unlink" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Unlink" }));
    await expect(await within(dialog).findByText(/Only admins/)).toBeInTheDocument();
  },
};

export const ReadOnly: Story = { args: { canUpdate: false } };
