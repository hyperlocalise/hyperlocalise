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

import { ApiKeyStatusBadge } from "./key-status-badge";

const meta = {
  title: "Packages/Hyperlab/Managing keys/ApiKeyStatusBadge",
  component: ApiKeyStatusBadge,
  tags: ["autodocs"],
  args: { revoked: false },
} satisfies Meta<typeof ApiKeyStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Active")).toBeInTheDocument();
  },
};

export const Revoked: Story = {
  args: { revoked: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Revoked")).toBeInTheDocument();
  },
};
