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
  MessageBubble,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "./message";

const meta = {
  title: "UI/Message",
  component: Message,
  subcomponents: {
    MessageGroup,
    MessageAvatar,
    MessageHeader,
    MessageContent,
    MessageBubble,
    MessageFooter,
  },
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

/** Who wrote it, what they say and when. */
export const Default: Story = {
  render: (args) => (
    <Message {...args}>
      <MessageAvatar>HL</MessageAvatar>
      <MessageContent>
        <MessageHeader>Hyperlocalise</MessageHeader>
        <MessageBubble>
          The French release notes are ready. Should I send them for review?
        </MessageBubble>
        <MessageFooter>2 minutes ago</MessageFooter>
      </MessageContent>
    </Message>
  ),
};

/** `MessageGroup` holds a conversation. `align="end"` is for the reader's own messages. */
export const Conversation: Story = {
  render: () => (
    <MessageGroup>
      <Message>
        <MessageAvatar>HL</MessageAvatar>
        <MessageContent>
          <MessageBubble>
            The French release notes are ready. Should I send them for review?
          </MessageBubble>
          <MessageFooter>2 minutes ago</MessageFooter>
        </MessageContent>
      </Message>
      <Message align="end">
        <MessageAvatar>QA</MessageAvatar>
        <MessageContent>
          <MessageBubble>Yes, assign them to the Paris team.</MessageBubble>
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
        I sent 48 strings to the Paris team.
        <MessageFooter>Just now</MessageFooter>
      </MessageContent>
    </Message>
  ),
};
