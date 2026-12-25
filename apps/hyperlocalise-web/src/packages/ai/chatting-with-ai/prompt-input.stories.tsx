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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "./prompt-input";

const meta = {
  title: "Packages/AI/Chatting with AI/Prompt Input",
  component: PromptInput,
  subcomponents: {
    PromptInputProvider,
    PromptInputBody,
    PromptInputTextarea,
    PromptInputFooter,
    PromptInputTools,
    PromptInputButton,
    PromptInputSubmit,
  },
  tags: ["autodocs"],
  argTypes: { children: { control: false } },
  args: { onSubmit: fn() },
  render: (args) => (
    <PromptInputProvider>
      <PromptInput {...args}>
        <PromptInputBody>
          <PromptInputTextarea aria-label="Message" />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools>
            <PromptInputButton size="sm" tooltip="Choose which project to ask about">
              Checkout
            </PromptInputButton>
          </PromptInputTools>
          <PromptInputSubmit />
        </PromptInputFooter>
      </PromptInput>
    </PromptInputProvider>
  ),
} satisfies Meta<typeof PromptInput>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Enter sends, and the box is empty again. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    const box = canvas.getByRole("textbox", { name: "Message" });
    await userEvent.type(box, "Which strings changed?{Enter}");
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        { text: "Which strings changed?", files: [] },
        expect.anything(),
      ),
    );
    await expect(box).toHaveValue("");
  },
};

/** Sending failed, so the words come back instead of getting lost. */
export const SendFailed: Story = {
  tags: ["!autodocs"],
  args: { onSubmit: fn(async () => Promise.reject(new Error("offline"))) },
  play: async ({ canvas }) => {
    const box = canvas.getByRole("textbox", { name: "Message" });
    await userEvent.type(box, "Which strings changed?{Enter}");
    await waitFor(() => expect(box).toHaveValue("Which strings changed?"));
  },
};

/** While the answer arrives, the button stops it. */
export const Answering: Story = {
  render: (args) => (
    <PromptInput {...args}>
      <PromptInputBody>
        <PromptInputTextarea aria-label="Message" />
      </PromptInputBody>
      <PromptInputFooter>
        <PromptInputTools />
        <PromptInputSubmit status="streaming" onStop={fn()} />
      </PromptInputFooter>
    </PromptInput>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Stop" })).toBeEnabled();
  },
};
