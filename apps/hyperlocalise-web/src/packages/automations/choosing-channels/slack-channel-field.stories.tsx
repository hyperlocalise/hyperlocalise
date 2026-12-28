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
import { expect, fn } from "storybook/test";

import { SlackChannelField } from "./slack-channel-field";

const meta = {
  title: "Packages/Automations/Choosing channels",
  component: SlackChannelField,
  args: { value: "C0123456789", lookup: { status: "unknown" }, onChange: fn() },
  decorators: [
    (Story) => (
      <main className="max-w-md p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta<typeof SlackChannelField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { args: { value: "" } };

export const Checking: Story = { args: { lookup: { status: "checking" } } };

export const Found: Story = {
  args: { lookup: { status: "found", name: "release-notes", private: true } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("#release-notes (private)")).toBeInTheDocument();
  },
};

/** What the field knows says more than why the save was refused, so only that is shown. */
export const NotFound: Story = {
  args: { lookup: { status: "not_found" }, error: "Choose a channel." },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Channel not found/)).toBeInTheDocument();
    await expect(canvas.queryByText("Choose a channel.")).toBeNull();
  },
};

export const Malformed: Story = { args: { value: "general", lookup: { status: "malformed" } } };

export const CouldNotCheck: Story = { args: { lookup: { status: "failed" } } };
