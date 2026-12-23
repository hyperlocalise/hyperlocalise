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

import { Reasoning, ReasoningContent, ReasoningTrigger } from "./reasoning";

const meta = {
  title: "Packages/Chatting with AI/Reasoning",
  component: Reasoning,
  render: (args) => (
    <Reasoning {...args}>
      <ReasoningTrigger />
      <ReasoningContent>
        The glossary asks for the formal form, so I should use "Ihr" and not "dein".
      </ReasoningContent>
    </Reasoning>
  ),
} satisfies Meta<typeof Reasoning>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens by itself while the agent thinks. */
export const Thinking: Story = {
  args: { isStreaming: true },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText(/formal form/)).toBeVisible());
  },
};

export const Finished: Story = {
  args: { duration: 12, defaultOpen: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/formal form/)).toBeNull();
    await userEvent.click(canvas.getByRole("button"));
    await waitFor(() => expect(canvas.getByText(/formal form/)).toBeVisible());
  },
};
