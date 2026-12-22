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
import { expect, fn, userEvent, within } from "storybook/test";

import { CopyButton, CopyField } from "./copy-button";

const meta = {
  title: "UI/Copy Button",
  component: CopyButton,
  args: { value: "https://cdn.example.com/manifest.json" },
  beforeEach: () => {
    // The browser that runs the stories may refuse clipboard access.
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: fn().mockResolvedValue(undefined) },
    });
    return () => {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    };
  },
} satisfies Meta<typeof CopyButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: (args) => (
    <div className="flex max-w-md flex-col items-start gap-6 p-6">
      <div className="flex items-center gap-2">
        <CopyButton {...args} label="Copy link" />
        <CopyButton {...args} label="Copy link, small" size="icon-xs" variant="quiet" />
        <CopyButton {...args} label="Copy link, outlined" variant="outline" />
        <CopyButton {...args} label="Copy link, disabled" disabled />
      </div>
      <div className="flex items-center gap-2">
        <CopyButton {...args}>Copy token</CopyButton>
        <CopyButton {...args} variant="ghost" size="xs">
          Copy text
        </CopyButton>
      </div>
      <CopyField label="Manifest URL" value={args.value as string} />
      <CopyField label="Hash" value={"9f86d081884c7d659a2feaa0c55ad015".repeat(3)} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Copy token" }));
    await expect(await canvas.findByText("Copied")).toBeInTheDocument();
  },
};
