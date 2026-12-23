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

import { AiElementErrorBoundary } from "./ai-element-error-boundary";

let broken = true;

/** Fails to draw until it is told to stop. */
function Reply() {
  if (broken) throw new Error("Unexpected end of table");
  return <p>Three strings changed.</p>;
}

const meta = {
  title: "Packages/Chatting with AI/AI Element Error Boundary",
  component: AiElementErrorBoundary,
  args: { scope: "message", onError: fn(), children: <Reply /> },
  beforeEach: () => {
    broken = true;
  },
} satisfies Meta<typeof AiElementErrorBoundary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The rest of the conversation keeps working, and the app hears about the failure. */
export const Failed: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("alert")).toBeVisible();
    await expect(args.onError).toHaveBeenCalled();
  },
};

export const TryAgain: Story = {
  play: async ({ canvas }) => {
    broken = false;
    await userEvent.click(await canvas.findByRole("button"));
    await expect(await canvas.findByText("Three strings changed.")).toBeVisible();
  },
};

export const ToolFailed: Story = { args: { scope: "tool" } };
