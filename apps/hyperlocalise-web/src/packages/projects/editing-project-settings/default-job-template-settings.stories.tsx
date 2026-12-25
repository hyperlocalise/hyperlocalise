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
import { expect, fn, screen, userEvent } from "storybook/test";

import { DefaultJobTemplateSettings } from "./default-job-template-settings";

const meta = {
  title: "Packages/Projects/Editing project settings/Default job template",
  component: DefaultJobTemplateSettings,
  args: {
    defaultJobTemplateId: null,
    options: [
      { id: "review", name: "Two-step review with legal sign-off" },
      { id: "quick", name: "Quick fix" },
    ],
    isLoading: false,
    loadError: undefined,
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof DefaultJobTemplateSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

async function chooseQuickFix() {
  await userEvent.click(screen.getByRole("combobox"));
  await userEvent.click(await screen.findByRole("option", { name: "Quick fix" }));
}

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await chooseQuickFix();
    await expect(args.onSave).toHaveBeenCalledWith("quick");
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
  },
};

export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("Only project managers can change it."))) },
  play: async ({ canvas }) => {
    await chooseQuickFix();
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Only project managers can change it.",
    );
  },
};
