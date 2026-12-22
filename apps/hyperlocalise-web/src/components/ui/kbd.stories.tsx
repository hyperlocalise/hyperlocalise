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

import { Kbd, KbdGroup } from "./kbd";

const meta = {
  title: "UI/Kbd",
  component: Kbd,
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex items-center gap-3 p-6">
      <KbdGroup>
        <Kbd>Ctrl</Kbd>
        <Kbd>K</Kbd>
      </KbdGroup>
      <KbdGroup>
        <Kbd>G</Kbd>
        <Kbd>P</Kbd>
      </KbdGroup>
      <Kbd>Esc</Kbd>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Ctrl").closest("kbd")).toHaveAttribute("data-slot", "kbd");
    await expect(canvas.getByText("K").closest("kbd")).toHaveAttribute("data-slot", "kbd");
  },
};

/** Keys keep their left-to-right order on a right-to-left page. */
export const RightToLeft: Story = {
  ...Overview,
  globals: { direction: "rtl" },
  play: async ({ canvas }) => {
    await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
    const left = (key: string) => canvas.getByText(key).getBoundingClientRect().left;
    await expect(left("Ctrl")).toBeLessThan(left("K"));
  },
};
