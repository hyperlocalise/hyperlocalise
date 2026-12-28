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

import { ContentEditorSegmentLockToggle } from "./lock-toggle";

const meta = {
  title: "Packages/Content editor/Changing strings/Lock Toggle",
  component: ContentEditorSegmentLockToggle,
  args: { segmentId: "1", isLocked: false, onToggle: fn() },
} satisfies Meta<typeof ContentEditorSegmentLockToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unlocked: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onToggle).toHaveBeenCalledOnce();
  },
};

export const Locked: Story = { args: { isLocked: true } };

export const WithLabel: Story = { args: { isLocked: true, showLabel: true, size: undefined } };
