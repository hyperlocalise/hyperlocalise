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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, waitFor } from "storybook/test";

import { Button } from "./button";
import { Rows } from "./layout/rows";
import { LoadError } from "./load-error";

const meta = {
  title: "UI/Load Error",
  component: LoadError,
  tags: ["autodocs"],
  args: {
    title: "Terms didn’t load",
    description: "Check your connection, then try again.",
    size: "default",
    frame: "outline",
    retrying: false,
    onRetry: fn(),
  },
  argTypes: {
    title: { control: "text" },
    description: { control: "text" },
    titleTagName: { control: false },
    actions: { control: false },
  },
} satisfies Meta<typeof LoadError>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Takes the place of a page or section. */
export const Default: Story = {};

/** `size="compact"` for panels, dialogs, and above content that did load. */
export const Compact: Story = {
  render: (args) => (
    <Rows spacing="3u">
      <LoadError {...args} size="compact" />
      <LoadError title={args.title} onRetry={args.onRetry} size="compact" />
      <div className="w-64">
        <LoadError {...args} size="compact" />
      </div>
    </Rows>
  ),
};

/** Leave out `onRetry` when trying again can't help, and offer another way on. */
export const WithoutRetry: Story = {
  args: {
    title: "You can’t see this automation",
    description: "It was deleted, or you no longer have access to it.",
    onRetry: undefined,
    actions: (
      <Button size="sm" variant="ghost">
        Back to automations
      </Button>
    ),
  },
};

/** `retrying` shows a spinner on the button, which keeps the focus. */
export const Retrying: Story = {
  render: function Render(args) {
    const [retrying, setRetrying] = useState(false);
    return (
      <Rows spacing="3u">
        <LoadError {...args} retrying={retrying} onRetry={() => setRetrying(true)} />
        <LoadError {...args} retrying size="compact" />
      </Rows>
    );
  },
  play: async ({ canvas, userEvent }) => {
    const [retry] = canvas.getAllByRole("button", { name: "Try again" });
    await userEvent.click(retry!);
    await waitFor(() => expect(retry).toHaveAttribute("aria-busy", "true"));
    await expect(retry).toHaveFocus();
  },
};
