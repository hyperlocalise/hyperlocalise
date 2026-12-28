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

import { HyperlabLoadError } from "./load-error";

const meta = {
  title: "Packages/Hyperlab/Showing pages/HyperlabLoadError",
  component: HyperlabLoadError,
  tags: ["autodocs"],
  args: { error: new Error("The server didn't answer."), onRetry: fn() },
} satisfies Meta<typeof HyperlabLoadError>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

/** In dialogs and above content that did load. */
export const Compact: Story = {
  args: { size: "compact" },
};
