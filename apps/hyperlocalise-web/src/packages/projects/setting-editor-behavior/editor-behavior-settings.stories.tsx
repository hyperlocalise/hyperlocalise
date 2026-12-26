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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { EditorBehaviorSettings } from "./editor-behavior-settings";

const meta = {
  title: "Packages/Projects/Setting editor behavior/Editor behavior",
  component: EditorBehaviorSettings,
  args: {
    behavior: {
      automaticallyGroupIdenticalStrings: false,
      approvedTranslationsOnSourceChange: "stay_approved",
      deliveryRequirement: "two_reviews",
      sourceTextEditable: true,
      sourceReviewRequired: true,
    },
    isLoading: false,
    isError: false,
    isRetrying: false,
    canManage: true,
    onRetry: fn(),
    onPreviewGrouping: fn(async () => ({ affectedOccurrences: 1284, groups: 317 })),
    onChange: fn(async () => {}),
  },
} satisfies Meta<typeof EditorBehaviorSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** People see what merging would change before they agree. */
export const MergingIdenticalStrings: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(
      canvas.getByRole("switch", { name: "Automatically merge identical strings" }),
    );
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.getByText(/1,284 occurrences into 317 strings/)).toBeInTheDocument();
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

/** While it asks, a failed save shows in the question. */
export const ConfirmedSaveFailed: Story = {
  args: { onChange: fn(() => Promise.reject(new Error("The project is being moved."))) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("switch", { name: "Allow source text editing" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Stop editing here" }));
    await expect(await dialog.findByText("The project is being moved.")).toBeInTheDocument();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { behavior: undefined, isLoading: true } };

export const LoadFailed: Story = { args: { behavior: undefined, isError: true } };
