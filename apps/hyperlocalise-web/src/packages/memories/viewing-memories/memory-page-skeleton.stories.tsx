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
import { expect } from "storybook/test";

import { MemoryPageSkeleton } from "./memory-page-skeleton";

const meta = {
  title: "Packages/Memories/Viewing memories/Page skeleton",
  component: MemoryPageSkeleton,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
} satisfies Meta<typeof MemoryPageSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Loading translation memory",
    );
  },
};
