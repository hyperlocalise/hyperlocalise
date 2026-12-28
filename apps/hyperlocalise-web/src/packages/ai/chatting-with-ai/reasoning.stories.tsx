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

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["isStreaming", "duration", "defaultOpen", "open", "onOpenChange", "children"];

const meta = {
  title: "Packages/AI/Chatting with AI/Reasoning",
  component: Reasoning,
  subcomponents: { ReasoningTrigger, ReasoningContent },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  argTypes: { children: { control: false }, open: { control: false } },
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

/** Closed when it is finished, with how many seconds it took. */
export const Default: Story = {
  args: { duration: 12, defaultOpen: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/formal form/)).toBeNull();
    await userEvent.click(canvas.getByRole("button"));
    await waitFor(() => expect(canvas.getByText(/formal form/)).toBeVisible());
  },
};

/** It opens by itself while the agent thinks. */
export const Thinking: Story = {
  args: { isStreaming: true },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText(/formal form/)).toBeVisible());
  },
};
