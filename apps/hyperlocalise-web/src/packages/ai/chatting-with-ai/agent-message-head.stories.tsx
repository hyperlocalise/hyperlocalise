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

import { AgentMessageHead } from "./agent-message-head";

const meta = {
  title: "Packages/AI/Chatting with AI/Agent Message Head",
  component: AgentMessageHead,
  tags: ["autodocs"],
  args: { time: "2m" },
} satisfies Meta<typeof AgentMessageHead>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Above a finished reply. */
export const Default: Story = {};

/** Before there is anything to read, it says what the agent does. */
export const Working: Story = {
  args: { isWorking: true, time: null, status: { key: "thinking", text: "Thinking…" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Thinking…");
  },
};

/** The reply is being written: the face still breathes, and the time comes at the end. */
export const Writing: Story = { args: { isWorking: true, time: null } };
