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

import { MemoryImportReportPlaceholder } from "./memory-import-report-placeholder";

const meta = {
  title: "Packages/Memories/Reviewing imports/Report placeholder",
  component: MemoryImportReportPlaceholder,
  args: { state: "loading", onRetry: fn() },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MemoryImportReportPlaceholder>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};

export const Failed: Story = {
  args: { state: "failed" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toBeVisible();
  },
};

/** The report is gone, or people may not see it, so there is nothing to try again. */
export const Unavailable: Story = {
  args: { state: "unavailable" },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
