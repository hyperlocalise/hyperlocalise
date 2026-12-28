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

import { Button } from "@/components/ui/button";

import { ContentEditorBulkBar } from "./bulk-bar";

const meta = {
  title: "Packages/Content editor/Changing selected strings",
  component: ContentEditorBulkBar,
  args: {
    selectedCount: 12,
    canMutate: true,
    isBulkActionPending: false,
    selectAllButton: (
      <Button variant="ghost" size="compact">
        Select all loaded (48)
      </Button>
    ),
    onClearChecked: fn(),
    onBulkApprove: fn(),
    onBulkSkip: fn(),
    onBulkHide: fn(),
    onBulkUnhide: fn(),
    onBulkLock: fn(),
    onBulkUnlock: fn(),
    onBulkApproveSource: fn(),
    onBulkCreateTask: fn(),
    onBulkEditTags: fn(),
    onBulkEditLimits: fn(),
    onBulkDeleteComments: fn(),
    onDone: fn(),
  },
} satisfies Meta<typeof ContentEditorBulkBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("12 selected");
    await userEvent.click(canvas.getByRole("button", { name: "More" }));
    const lock = await screen.findByRole("menuitem", { name: /^Lock/ });
    await waitFor(() => expect(lock).toBeVisible());
    await userEvent.click(lock);
    await expect(args.onBulkLock).toHaveBeenCalled();
  },
};

/** The strings are saved one by one, so people can stop part way. */
export const Running: Story = {
  args: {
    canMutate: false,
    isBulkActionPending: true,
    bulkAction: "approve",
    bulkProgress: { completed: 7, total: 12 },
    onStopBulkAction: fn(),
  },
};

/** Where several languages are on screen, the actions say which one they change. */
export const OneLanguage: Story = { args: { actionLocale: "zh-Hant-TW", selectedCount: 1284 } };
