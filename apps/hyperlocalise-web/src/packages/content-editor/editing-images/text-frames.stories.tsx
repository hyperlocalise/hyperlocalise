"use client";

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
import { expect, fn, userEvent } from "storybook/test";

import { TextFrames } from "./text-frames";

const meta = {
  title: "Packages/Content editor/Editing images/Text Frames",
  component: TextFrames,
  args: {
    selectedId: "matches",
    onSelect: fn(),
    frames: ([null, "outdated", "mismatch", "matches"] as const).map((state, index) => ({
      id: state ?? "plain",
      number: index + 1,
      bounds: { x: 0.05 + index * 0.24, y: 0.3, width: 0.18, height: 0.4 },
      state,
    })),
  },
  decorators: [
    (Story) => (
      <div className="relative aspect-video max-w-2xl bg-card">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TextFrames>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Not compared, needs an update, doesn't match, and matches. */
export const EveryState: Story = {};

/** A frame says whether it was opened with the keyboard. */
export const Select: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, args }) => {
    const [first] = canvas.getAllByRole("button");
    first!.focus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onSelect).toHaveBeenLastCalledWith("plain", false);
  },
};
