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
import { useState } from "react";
import { expect, screen } from "storybook/test";

import { Button } from "./button";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { Message, MessageBubble, MessageContent, MessageFooter } from "./message";
import { MessageReaction, type Reaction } from "./message-reaction";

const MANY = ["fr-CA", "ja-JP", "pt-BR", "de-DE", "ko-KR", "it-IT", "nl-NL"];

const meta = {
  title: "UI/Message reaction",
  component: MessageReaction,
  tags: ["autodocs"],
  args: {
    reaction: { locales: ["fr-FR", "de-DE"] },
    label: "Hyperlocalise took on French and German",
  },
  argTypes: { reaction: { control: "object" } },
  render: (args) => (
    <Box maxWidth="form">
      <Message align="end">
        <MessageContent>
          <MessageBubble>Can you localize the hero section for French and German?</MessageBubble>
          <MessageFooter>
            <MessageReaction {...args} />2 minutes ago
          </MessageFooter>
        </MessageContent>
      </Message>
    </Box>
  ),
} satisfies Meta<typeof MessageReaction>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The languages the agent took on, on the edge of the message that asked for them. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Hyperlocalise took on French and German")).toBeInTheDocument();
  },
};

/** 👀 the agent has started, ❤️ you're welcome, 🎉 good news. */
export const Emoji: Story = {
  args: { reaction: { emoji: "👀" }, label: "Hyperlocalise is on it" },
};

/** More than four languages are three flags and a number. All the names are there on hover. */
export const ManyLanguages: Story = {
  args: { reaction: { locales: MANY }, label: "Hyperlocalise took on seven languages" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByText("+4"));
    await expect(await screen.findByText("nl-NL")).toBeInTheDocument();
  },
};

/** Under a message shorter than the mark, the time stays beside it. */
export const ShortMessage: Story = {
  render: (args) => (
    <Box maxWidth="form">
      <Message align="end">
        <MessageContent>
          <MessageBubble>Yes</MessageBubble>
          <MessageFooter>
            <MessageReaction {...args} />
            now
          </MessageFooter>
        </MessageContent>
      </Message>
    </Box>
  ),
};

const STEPS: (Reaction | null)[] = [
  null,
  { emoji: "👀" },
  { locales: ["fr-FR", "de-DE", "ja-JP"] },
  { emoji: "❤️" },
];

/** Marks take each other's place, and the last one leaves. */
export const Changing: Story = {
  render: function Changing(args) {
    const [step, setStep] = useState(0);
    return (
      <Rows spacing="2u" align="start">
        <MessageReaction {...args} reaction={STEPS[step]!} announce />
        <Button size="sm" variant="outline" onClick={() => setStep((step + 1) % STEPS.length)}>
          Next mark
        </Button>
      </Rows>
    );
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText("Hyperlocalise took on French and German")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Next mark" }));
    await expect(canvas.getByText("👀")).toBeInTheDocument();
  },
};
