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

import { Shimmer } from "./shimmer";

const meta = {
  title: "Packages/AI/Chatting with AI/Shimmer",
  component: Shimmer,
  tags: ["autodocs"],
  argTypes: { as: { control: false }, children: { control: "text" } },
  args: { children: "Reading the style guide…" },
} satisfies Meta<typeof Shimmer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Say what is happening, not only that something is. */
export const Default: Story = {};
