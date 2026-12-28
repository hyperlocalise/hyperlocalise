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
    frames: [
      { id: "plain", state: null },
      { id: "outdated", state: "outdated" as const },
      { id: "long", state: "outdated" as const, mayNotFit: true },
      { id: "mismatch", state: "mismatch" as const },
      { id: "matches", state: "matches" as const },
    ].map((frame, index) => ({
      ...frame,
      number: index + 1,
      bounds: { x: 0.04 + index * 0.19, y: 0.3, width: 0.15, height: 0.4 },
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

/** Not compared, needs an update, may not fit, doesn't match, and matches, which is picked. */
export const EveryState: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Select text layer 3: Needs update, May not fit" }),
    ).toBeVisible();
  },
};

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
