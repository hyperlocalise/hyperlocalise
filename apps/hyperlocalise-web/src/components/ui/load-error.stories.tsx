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
import { LoadError } from "./load-error";

const meta = {
  title: "UI/Load Error",
  component: LoadError,
  args: {
    title: "Terms didn’t load",
    description: "Check your connection, then try again.",
    onRetry: fn(),
  },
} satisfies Meta<typeof LoadError>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Section: Story = {
  render: (args) => (
    <div className="max-w-3xl p-6">
      <LoadError {...args} />
    </div>
  ),
};

export const Compact: Story = {
  render: (args) => (
    <div className="grid max-w-3xl gap-6 p-6">
      <LoadError {...args} size="compact" />
      <LoadError title={args.title} onRetry={args.onRetry} size="compact" />
      <div className="w-64">
        <LoadError {...args} size="compact" />
      </div>
      <div className="w-64 rounded-lg border px-3">
        <LoadError {...args} size="compact" frame="none" />
      </div>
    </div>
  ),
};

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
  render: (args) => (
    <div className="max-w-3xl p-6">
      <LoadError {...args} />
    </div>
  ),
};

export const Retrying: Story = {
  render: function Render(args) {
    const [retrying, setRetrying] = useState(false);
    return (
      <div className="grid max-w-3xl gap-6 p-6">
        <LoadError {...args} retrying={retrying} onRetry={() => setRetrying(true)} />
        <LoadError {...args} retrying size="compact" />
      </div>
    );
  },
  play: async ({ canvas, userEvent }) => {
    const [retry] = canvas.getAllByRole("button", { name: "Try again" });
    await userEvent.click(retry!);
    await waitFor(() => expect(retry).toHaveAttribute("aria-busy", "true"));
    await expect(retry).toHaveFocus();
  },
};
