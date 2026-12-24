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

import { Box } from "./layout/box";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "./message";

function Bubble({ children }: { children: string }) {
  return <div className="rounded-2xl bg-muted px-3.5 py-2">{children}</div>;
}

const meta = {
  title: "UI/Message",
  component: Message,
  subcomponents: { MessageGroup, MessageAvatar, MessageHeader, MessageContent, MessageFooter },
  tags: ["autodocs"],
  args: { align: "start" },
  argTypes: { align: { control: "inline-radio" }, children: { control: false } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Message>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Who wrote it, what they say and when. The bubble is yours to draw. */
export const Default: Story = {
  render: (args) => (
    <Message {...args}>
      <MessageAvatar className="size-8 text-xs">HL</MessageAvatar>
      <MessageContent>
        <MessageHeader>Hyperlocalise</MessageHeader>
        <Bubble>The French release notes are ready. Should I send them for review?</Bubble>
        <MessageFooter>2 minutes ago</MessageFooter>
      </MessageContent>
    </Message>
  ),
};

/** `MessageGroup` holds a conversation. `align="end"` is for the reader's own messages. */
export const Conversation: Story = {
  render: () => (
    <MessageGroup className="gap-6">
      <Message>
        <MessageAvatar className="size-8 text-xs">HL</MessageAvatar>
        <MessageContent>
          <Bubble>The French release notes are ready. Should I send them for review?</Bubble>
          <MessageFooter>2 minutes ago</MessageFooter>
        </MessageContent>
      </Message>
      <Message align="end">
        <MessageAvatar className="size-8 text-xs">QA</MessageAvatar>
        <MessageContent>
          <div className="rounded-2xl bg-primary-solid px-3.5 py-2 text-primary-foreground">
            Yes, assign them to the Paris team.
          </div>
          <MessageFooter>Just now</MessageFooter>
        </MessageContent>
      </Message>
    </MessageGroup>
  ),
};

/** Without a bubble, for the long answers of an assistant. */
export const Plain: Story = {
  render: () => (
    <Message>
      <MessageContent>
        <div data-variant="ghost">I sent 48 strings to the Paris team.</div>
        <MessageFooter>Just now</MessageFooter>
      </MessageContent>
    </Message>
  ),
};
