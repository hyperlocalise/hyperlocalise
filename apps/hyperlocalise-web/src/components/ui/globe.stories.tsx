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
import { expect, waitFor } from "storybook/test";

import { Globe } from "./globe";

const meta = {
  title: "UI/Globe",
  component: Globe,
  tags: ["autodocs"],
} satisfies Meta<typeof Globe>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It fills the width of its parent. */
export const Default: Story = {
  render: () => (
    <div className="size-96">
      <Globe />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("canvas")).toBeVisible());
  },
};
