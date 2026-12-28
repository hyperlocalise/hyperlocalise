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
import { expect, userEvent, waitFor } from "storybook/test";

import { ExploreToolActivity } from "./explore-tool-activity";
import type { ToolPart } from "./tool-activity";

function read(id: string, path: string, state: "input-available" | "output-available"): ToolPart {
  return state === "output-available"
    ? { type: "tool-read", toolCallId: id, state, input: { path }, output: {} }
    : { type: "tool-read", toolCallId: id, state, input: { path } };
}

const meta = {
  title: "Packages/AI/Chatting with AI/Explore Tool Activity",
  component: ExploreToolActivity,
  tags: ["autodocs"],
  argTypes: { parts: { control: false }, renderToolPart: { control: false } },
  args: { renderToolPart: (part) => <p key={part.toolCallId}>{part.toolCallId}</p> },
} satisfies Meta<typeof ExploreToolActivity>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One line that says what the agent looks at right now. */
export const Default: Story = {
  args: { parts: [read("read-1", "locales/de.json", "input-available")] },
};

/** It adds up what the agent looked at. Click the line to see each call. */
export const Finished: Story = {
  args: {
    parts: [
      read("read-1", "locales/de.json", "output-available"),
      read("read-2", "locales/en.json", "output-available"),
    ],
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button"));
    await waitFor(() => expect(canvas.getByText("read-2")).toBeVisible());
  },
};

/** It opens by itself, so the failure isn't hidden. */
export const Failed: Story = {
  args: {
    parts: [
      {
        type: "tool-read",
        toolCallId: "read-1",
        state: "output-error",
        input: { path: "locales/de.json" },
        errorText: "File not found",
      },
    ],
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("read-1")).toBeVisible());
  },
};
