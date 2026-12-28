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

import { MiddleCutText } from "./middle-cut-text";

const meta = {
  title: "UI/Middle Cut Text",
  component: MiddleCutText,
  tags: ["autodocs"],
  args: { children: "Q3-regulatory-disclosures-european-markets-final-v12.docx" },
  render: (args) => (
    <div className="w-64 text-sm">
      <MiddleCutText {...args} />
    </div>
  ),
} satisfies Meta<typeof MiddleCutText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(String(meta.args.children));
    const end = canvasElement.querySelector("[data-slot=middle-cut-text]")!.lastElementChild!;
    await expect(end).toHaveTextContent("-v12.docx");
    await expect(end.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvasElement.querySelector(".w-64")!.getBoundingClientRect().right,
    );
  },
};

/** A short name is shown in full. */
export const Short: Story = { args: { children: "home.json" } };
