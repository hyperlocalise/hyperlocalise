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

import { PlaceholderFormatDialog, type PlaceholderSettings } from "./placeholder-format-dialog";

const SAVED: PlaceholderSettings = {
  messageFormat: "auto",
  placeholderPatterns: [],
  usesProjectPlaceholderPatterns: true,
  projectPlaceholderPatterns: [],
};

const meta = {
  title: "Packages/Files/Changing files/Placeholder Format Dialog",
  component: PlaceholderFormatDialog,
  parameters: { layout: "fullscreen" },
  args: { open: true, onOpenChange: fn(), settings: SAVED, onSave: fn() },
} satisfies Meta<typeof PlaceholderFormatDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoProjectPatterns: Story = {};
export const ProjectPatterns: Story = {
  args: {
    settings: {
      ...SAVED,
      messageFormat: "icu",
      placeholderPatterns: [":\\w+"],
      projectPlaceholderPatterns: [":\\w+"],
    },
  },
  play: async ({ args }) => {
    // The file's own list starts from what it uses now.
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Use the project's patterns" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      messageFormat: "icu",
      placeholderPatterns: [":\\w+"],
    });
  },
};
/** 20 patterns, the longest that are allowed. Save stays in view. */
export const WorstCase: Story = {
  args: {
    settings: {
      ...SAVED,
      messageFormat: "i18next",
      usesProjectPlaceholderPatterns: false,
      placeholderPatterns: Array.from(
        { length: 20 },
        (_, index) => `\\[\\[${"customer_account_reference_".repeat(6)}${index}\\]\\]`,
      ),
    },
  },
  play: async () => {
    const save = await screen.findByRole("button", { name: "Save" });
    await expect(save).toBeEnabled();
    await waitFor(() =>
      expect(save.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );
  },
};
export const Loading: Story = { args: { settings: null } };
export const NotLoaded: Story = {
  args: {
    settings: null,
    loadFailure: {
      reason: "The file is no longer in the project.",
      retrying: false,
      onRetry: fn(),
    },
  },
};
